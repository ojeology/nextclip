/* BRYME Play — detail definitions (part of speech, pronunciation, example).
 *
 * WHY THIS IS A SEPARATE FILE
 * ---------------------------
 * play-data.js is fetched by every visitor on every play page. Adding POS,
 * IPA and example sentences inline pushed it from ~102 KB to ~134 KB
 * compressed - a third more data on a metered Nigerian mobile connection, for
 * information that is only ever read on a result screen.
 *
 * So the detail lives here, is fetched on demand, and is cached by the browser
 * afterwards. A player who never opens a result card never downloads it.
 *
 * IT IS GENERATED. scripts/build-play.py writes it from
 * content/play/definitions-extra.json, trimmed to words that are reachable
 * from some level, puzzle or question, exactly like the glosses.
 *
 * Loading is exposed as BRYME_DEFS.load(), which resolves to the object (or
 * null if the fetch fails, so a slow connection degrades to plain glosses
 * rather than a broken card).
 */
window.BRYME_DEFS = (function () {
  'use strict';

  var URL = '/assets/play-definitions-data.js';
  var cache = null;
  var pending = null;

  function load() {
    if (cache) return Promise.resolve(cache);
    if (pending) return pending;
    if (typeof window.fetch !== 'function') return Promise.resolve(null);

    // A STALLED REQUEST MUST NOT STALL THE FEATURE.
    // On a slow or lossy mobile connection a fetch can sit unanswered for a
    // very long time. Without a deadline, anything awaiting this (the word
    // card, the recap enrichment, the Detective daily pool) waits with it, and
    // the page looks broken rather than plain. Ten seconds is far longer than
    // this file takes on any working connection, and short enough that a dead
    // request is abandoned while the player is still on the screen.
    var ctl = (typeof window.AbortController === 'function')
      ? new window.AbortController() : null;
    var timer = ctl ? window.setTimeout(function () { ctl.abort(); }, 10000) : 0;

    pending = window.fetch(URL, {
      credentials: 'same-origin',
      signal: ctl ? ctl.signal : undefined,
    })
      .then(function (r) {
        if (!r.ok) throw new Error('definitions ' + r.status);
        return r.text();
      })
      .then(function (text) {
        // The file assigns window.BRYME_PLAY_DETAILS. It is read here without
        // evaluating anything.
        //
        // IT USED TO USE `new Function(text)`, AND THAT SILENTLY BROKE
        // PRODUCTION.
        //
        // The live site is served with
        //   script-src 'self' https:
        // which has no 'unsafe-eval'. `new Function` is eval: the browser threw
        // an error, the trailing .catch() swallowed it and resolved to null,
        // and every caller degraded quietly. Nothing looked broken - the page
        // painted and the briefing appeared - but the deferred question bank
        // never arrived, so Vocabulary Clash could only resolve the 39 legacy
        // questions, a campaign round came out short, and the counter walked
        // off the end of it.
        //
        // It could not be reproduced locally because the dev server sends no
        // CSP at all. Parsing a data file must not require eval: the file is a
        // single `window.BRYME_PLAY_DETAILS = {...};` assignment, so take the
        // JSON after the marker and JSON.parse it.
        var payload = {};
        try {
          // ANCHOR ON THE ASSIGNMENT, NOT ON THE NAME.
          //
          // The first version of this searched for the bare string
          // 'BRYME_PLAY_DETAILS' - and the generated file mentions that name in
          // its own header COMMENT, which comes before the real assignment.
          // indexOf found the comment, the '=' search ran past the end of it,
          // and JSON.parse was handed a fragment of prose. The catch below
          // swallowed it, load() resolved to {}, and every definition card
          // silently lost its part of speech, its pronunciation and its
          // example - while the gloss line kept working, so nothing looked
          // broken enough to notice.
          var at = text.search(/BRYME_PLAY_DETAILS\s*=/);
          if (at !== -1) {
            var eq = text.indexOf('=', at);
            var json = text.slice(eq + 1).trim();
            if (json.charAt(json.length - 1) === ';') json = json.slice(0, -1);
            payload = JSON.parse(json) || {};
          }
        } catch (e) {
          payload = {};
        }

        // Two shapes to support: the older flat word->detail map, and the
        // current { defs, detectivePool }. Normalise so callers never care.
        cache = payload.defs ? payload.defs : payload;
        if (payload.detectivePool) window.BRYME_DETECTIVE_POOL = payload.detectivePool;
        if (payload.connectDaily) window.BRYME_CONNECT_DAILY = payload.connectDaily;
        if (payload.dailyGloss) window.BRYME_DAILY_GLOSS = payload.dailyGloss;
        if (payload.clashDaily) window.BRYME_CLASH_DAILY = payload.clashDaily;
        if (payload.clashBank) window.BRYME_CLASH_BANK = payload.clashBank;
        // The case campaigns ride in the same deferred file. Only the agency
        // page wants them, which is exactly why they are deferred - but they
        // are parked on their own global so a caller never has to know that.
        if (payload.cases) window.BRYME_CASES = payload.cases;
        // The investigation layer rides here too, on the same terms and for the
        // same reason: only the agency page needs it, so it is deferred with
        // everything else the agency reads.
        if (payload.investigations) window.BRYME_INVESTIGATIONS = payload.investigations;
        return cache;
      })
      .catch(function () {
        // Network error, abort, or a bad payload: degrade to plain glosses.
        // The caller checks for null, so nothing downstream needs a try/catch.
        cache = null;
        return null;
      })
      .then(function (v) {
        if (timer) window.clearTimeout(timer);
        pending = null;
        return v;
      });

    return pending;
  }

  return {
    load: load,
    peek: function () { return cache; },
  };
})();
