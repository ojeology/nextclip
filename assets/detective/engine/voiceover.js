/* BRYME Detective Games - narration.
 *
 * THE ROOT CAUSE THIS MODULE EXISTS TO FIX.
 *
 * The previous build narrated with three recorded mp3s (assets/case/vo-*.mp3).
 * The mechanism was never broken - the files load, play and end, verified with
 * instrumentation on window.Audio. The CONTENT was broken: the clips narrate
 * the Arthur Blackwood script that was replaced months ago, so a player hears
 * a briefing for a story that no longer exists. See docs/DETECTIVE-AUDIT.md §5.
 *
 * Recorded narration cannot disagree with itself only if someone re-records it
 * every time the script changes. Generated narration cannot disagree at all,
 * because the same strings that are spoken are the strings rendered as
 * captions. That is the whole reason this uses speechSynthesis.
 *
 * EVERYTHING HERE IS OPTIONAL BY CONSTRUCTION. If speech is unavailable, the
 * captions still run on a timer, so a muted phone, a browser without voices
 * and a player with speech turned off all get the same briefing.
 */
(function (root) {
  'use strict';

  var voices = [];
  var ready = false;

  function synth() {
    return root.speechSynthesis || null;
  }

  function available() {
    return !!(synth() && root.SpeechSynthesisUtterance);
  }

  /* VOICES LOAD LATE.
   *
   * Chrome populates getVoices() asynchronously and often returns [] on the
   * first call; Safari does the same on first load. Speaking with an empty
   * list still works (the engine picks a default) but quietly ignores the
   * brief's en-GB preference - which is the difference between a British
   * detective and an American one reading the same script. So we wait for
   * voiceschanged, with a timeout so a browser that never fires it cannot
   * hang the briefing.
   */
  function loadVoices() {
    var s = synth();
    if (!s) return Promise.resolve([]);
    var got = s.getVoices();
    if (got && got.length) { voices = got; ready = true; return Promise.resolve(voices); }
    return new Promise(function (resolve) {
      var settled = false;
      function finish() {
        if (settled) return;
        settled = true;
        voices = s.getVoices() || [];
        ready = true;
        resolve(voices);
      }
      try { s.addEventListener('voiceschanged', finish); } catch (e) {}
      /* Safari's older event path. */
      try { s.onvoiceschanged = finish; } catch (e) {}
      /* If nothing fires, speak with the default voice rather than nothing.
       * 1200ms is long enough for a cold Chrome and short enough that a tap
       * still feels answered. */
      setTimeout(finish, 1200);
    });
  }

  /* en-GB first, then any en, then whatever the device has. */
  function pickVoice() {
    if (!voices.length) return null;
    var i;
    for (i = 0; i < voices.length; i++) {
      if (/^en[-_]GB/i.test(voices[i].lang || '')) return voices[i];
    }
    for (i = 0; i < voices.length; i++) {
      if (/^en/i.test(voices[i].lang || '')) return voices[i];
    }
    return null;
  }

  /* ------------------------------------------------------------------ player */

  /* speak(lines, opts)
   *
   * lines: array of strings.
   * opts.onLine(i, text)  - called as each line STARTS, for captions.
   * opts.onDone()         - called once, whether spoken or timed out.
   * opts.rate, opts.pitch, opts.voiceName
   *
   * Returns a handle with .stop(). Stop is safe to call at any point, and the
   * handle refuses to fire onDone after it - otherwise "Skip briefing" would
   * start the game AND the briefing's own completion path would start it again.
   */
  function speak(lines, opts) {
    opts = opts || {};
    lines = (lines || []).slice();
    var stopped = false;
    var timer = null;
    var idx = 0;
    var s = synth();
    var sound = root.BRYMESound;
    var usable = available() && !(sound && sound.prefs && !sound.prefs().sound);
    var rate = typeof opts.rate === 'number' ? opts.rate : 0.92;
    var pitch = typeof opts.pitch === 'number' ? opts.pitch : 0.85;

    function clearTimer() { if (timer) { clearTimeout(timer); timer = null; } }

    function done() {
      if (stopped) return;
      stopped = true;
      clearTimer();
      if (opts.onDone) { try { opts.onDone(); } catch (e) {} }
    }

    /* A captioned fallback: each line gets a readable share of time based on
     * its length, so the briefing still paces itself with sound off. ~14 chars
     * per second is a comfortable silent read. */
    function timedFallback() {
      if (stopped) return;
      if (idx >= lines.length) { done(); return; }
      var text = lines[idx];
      if (opts.onLine) { try { opts.onLine(idx, text); } catch (e) {} }
      idx++;
      var ms = Math.max(1200, text.length * 70);
      timer = setTimeout(timedFallback, ms);
    }

    function sayNext() {
      if (stopped) return;
      if (sound && sound.prefs && !sound.prefs().sound) return timedFallback();
      if (idx >= lines.length) { done(); return; }
      var text = lines[idx];
      if (opts.onLine) { try { opts.onLine(idx, text); } catch (e) {} }
      idx++;

      var u;
      try {
        u = new root.SpeechSynthesisUtterance(text);
      } catch (e) {
        /* Constructing an utterance failed: fall back for the REST of the
         * briefing rather than dying on this line. */
        idx--;
        return timedFallback();
      }
      u.rate = rate;
      u.pitch = pitch;
      u.lang = 'en-GB';
      var v = pickVoice();
      if (v) u.voice = v;
      /* THE CAPTIONS MUST NOT DEPEND ON `onend`.
       *
       * Speech synthesis is the least reliable API in the browser: onend never
       * fires at all when there is no audio device, fires twice on some Safari
       * builds, and silently never arrives if the tab was backgrounded when the
       * utterance started. The briefing got away with trusting it because a
       * stalled briefing is a nuisance; the ENDING cannot, because a stalled
       * ending leaves the player looking at a frozen half-revealed page with
       * the episode-2 door still hidden - and a screenshot showed exactly that.
       *
       * So a timer runs alongside the utterance and advances the line whether or
       * not onend ever arrives. `onend` still wins when it fires first, because
       * it clears the timer; if it never fires the timer moves on by itself
       * after a generous estimate of the spoken length (speech runs at ~0.92
       * rate, so ~65ms per character, floored at 2.2s so a short line is still
       * readable). Whichever arrives first advances the script, and a guard
       * keeps a late `onend` from advancing a line that has already gone. */
      var advanced = false;
      function advance() {
        if (advanced || stopped) return;
        advanced = true;
        clearTimer();
        sayNext();
      }
      u.onend = advance;
      u.onerror = function () {
        if (stopped) return;
        if (advanced) return;
        clearTimer();
        timer = setTimeout(advance, Math.max(900, text.length * 55));
      };
      try {
        s.speak(u);
        clearTimer();
        timer = setTimeout(advance, Math.max(2200, text.length * 65));
      } catch (e) {
        clearTimer();
        timer = setTimeout(advance, Math.max(900, text.length * 55));
      }
    }

    if (!usable) {
      timedFallback();
    } else {
      /* voices may still be loading; start as soon as they are known so the
       * first line is spoken in the intended accent. */
      if (ready) sayNext();
      else loadVoices().then(function () { if (!stopped) sayNext(); });
    }

    return {
      stop: function () {
        if (stopped) return;
        stopped = true;
        clearTimer();
        if (s) { try { s.cancel(); } catch (e) {} }
      }
    };
  }

  /* A single cinematic slide. Unlike the briefing timer, advancement is
   * driven only by the browser's real onend event: if speech is blocked the
   * caller keeps manual navigation available instead of skipping ahead. */
  function speakCinematic(text, opts) {
    opts = opts || {};
    var s = synth(), stopped = false, u = null;
    if (!available()) { if (opts.onError) opts.onError('unavailable'); return {stop:function(){}}; }
    try {
      if (s) s.cancel();
      u = new root.SpeechSynthesisUtterance(String(text || ''));
      u.lang = 'en-GB';
      u.rate = typeof opts.rate === 'number' ? opts.rate : 0.92;
      u.pitch = typeof opts.pitch === 'number' ? opts.pitch : 0.9;
      var v = pickVoice(); if (v) u.voice = v;
      u.onstart = function () { if (!stopped && opts.onStart) opts.onStart(); };
      u.onboundary = function (event) { if (!stopped && opts.onBoundary) opts.onBoundary(event); };
      u.onend = function () { if (!stopped && opts.onDone) { stopped = true; opts.onDone(); } };
      u.onerror = function () { if (!stopped && opts.onError) { stopped = true; opts.onError('speech-error'); } };
      s.speak(u);
    } catch (e) { if (!stopped && opts.onError) { stopped = true; opts.onError('speech-error'); } }
    return { stop: function () { if (stopped) return; stopped = true; try { if (s) s.cancel(); } catch (e) {} } };
  }

  /* Speak one line on demand (the "Hear introduction" buttons). Cancels
   * anything already speaking so two introductions cannot overlap. */
  function speakOnce(text, opts) {
    opts = opts || {};
    var s = synth();
    if (s) { try { s.cancel(); } catch (e) {} }
    return speak([text], opts);
  }

  function stopAll() {
    var s = synth();
    if (s) { try { s.cancel(); } catch (e) {} }
  }

  /* Warm the voice list at module load so the first tap is not spent waiting. */
  if (available()) { loadVoices(); }

  var api = {
    available: available,
    speak: speak,
    speakOnce: speakOnce,
    speakCinematic: speakCinematic,
    stopAll: stopAll,
    loadVoices: loadVoices,
    _pickVoice: pickVoice
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEVoiceover = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
