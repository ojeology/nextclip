/* BRYME Play — sound engine.
 *
 * WHY THIS EXISTS
 * ---------------
 * Until now the games have been completely silent. Research on game feel is
 * unambiguous that audio is roughly half of "juice", and the player reviews of
 * every competitor we studied treat sound as part of the core loop, not a
 * garnish.
 *
 * WHY IT SYNTHESISES INSTEAD OF DOWNLOADING
 * -----------------------------------------
 * A .mp3 or .ogg bank of twelve effects is 150-400 KB. play-data.js is already
 * ~102 KB compressed, and most of our players are on metered mobile data in
 * Nigeria. WebAudio oscillators cost **zero download bytes** and can be tuned,
 * layered and pitch-shifted at runtime, which is exactly what makes a sound
 * bank feel cohesive rather than sampled. The trade is that synthesis will
 * never sound like a recorded orchestra - so the palette is deliberately
 * *soft mallet and marimba* (sine + triangle waves with fast decay), which
 * synthesis does well and which suits a word game's calm register.
 *
 * THE THREE MOBILE TRAPS, AND HOW EACH IS HANDLED
 * -----------------------------------------------
 * 1. AUTOPLAY. Every browser starts an AudioContext suspended. It can only be
 *    resumed inside a genuine user gesture. We therefore unlock on
 *    pointerup/touchend/click/keydown - NOT pointerdown/touchstart, which do
 *    not grant user activation on touch devices.
 * 2. iOS SILENT SWITCH. On iPhone, Web Audio is muted by the hardware ringer
 *    switch unless the audio session is declared as playback. We set
 *    navigator.audioSession.type = 'playback' where supported (iOS 17+).
 * 3. iOS "interrupted". A Web Audio context on iOS can enter a non-standard
 *    `interrupted` state after backgrounding. Any state that is not 'running'
 *    is treated as needing a resume - not just 'suspended'.
 *
 * iOS additionally wants a silent one-sample buffer played *inside* the
 * gesture before it will start. We do that too. One context is created and
 * reused for the whole page: Safari allows very few open contexts.
 *
 * NO SOUND UNTIL THE PLAYER ASKS
 * ------------------------------
 * The engine is inert until something calls unlock() from a gesture. Nothing
 * is played on load. Music never starts by itself. Both are toggleable and
 * both are remembered - see preference keys below.
 */
(function () {
  'use strict';

  var PREF_KEY = 'bryme.sound.v1';
  var ctx = null;
  var master = null;
  var musicBus = null;
  var ready = false;
  var unlocked = false;

  // Preferences. Sound is ON by default (the research is clear that silence is
  // a defect, not a neutral default), but it cannot actually make a noise
  // until a gesture, so defaulting on never surprises anyone with audio on
  // page load.
  /* MUSIC IS NOW ON BY DEFAULT.
   *
   * It shipped off, so the overwhelming majority of players never heard the
   * score at all - which makes "the music is not good" impossible to answer,
   * because for most people there was no music. A game that has a score should
   * play it.
   *
   * It still cannot start by itself: the engine only unlocks inside a real
   * gesture, so the first tap (the Start button) begins the music. Anyone who
   * does not want it turns it off once, and that choice is remembered in
   * bryme.sound.v1 forever - an explicit "off" is never overridden.
   *
   * A lower default music volume goes with this: the score sits under the
   * effects rather than opening at the level someone would pick deliberately.
   */
  var pref = { sound: true, music: true, volume: 0.7, musicVolume: 0.38 };

  function readPref() {
    try {
      var raw = window.localStorage.getItem(PREF_KEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return;
      if (typeof o.sound === 'boolean') pref.sound = o.sound;
      if (typeof o.music === 'boolean') pref.music = o.music;
      if (typeof o.volume === 'number' && o.volume >= 0 && o.volume <= 1) pref.volume = o.volume;
      if (typeof o.musicVolume === 'number' && o.musicVolume >= 0 && o.musicVolume <= 1) {
        pref.musicVolume = o.musicVolume;
      }
    } catch (e) { /* storage disabled: keep defaults */ }
  }

  function writePref() {
    try { window.localStorage.setItem(PREF_KEY, JSON.stringify(pref)); } catch (e) {}
  }

  readPref();

  /* ------------------------------------------------------------- context -- */

  function ensureContext() {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch (e) {
      return null;
    }
    master = ctx.createGain();
    master.gain.value = pref.volume;
    master.connect(ctx.destination);

    // Music sits on its own bus so that fading it out never touches effects.
    musicBus = ctx.createGain();
    musicBus.gain.value = pref.musicVolume;
    musicBus.connect(master);
    return ctx;
  }

  // A context that is not 'running' cannot make a sound. iOS reports a
  // non-standard 'interrupted' state after the app is backgrounded, so we
  // test for anything that is not 'running' rather than only 'suspended'.
  function resumeIfNeeded() {
    if (!ctx) return;
    if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
      try { ctx.resume(); } catch (e) {}
    }
  }

  function primeSilently() {
    // iOS will not start Web Audio from a gesture unless something is actually
    // played inside that gesture. A one-sample silent buffer is the standard
    // way to satisfy it without making a sound.
    try {
      var b = ctx.createBuffer(1, 1, 22050);
      var s = ctx.createBufferSource();
      s.buffer = b;
      s.connect(master);
      s.start(0);
    } catch (e) {}
  }

  /* UNLOCK, PROPERLY.
   *
   * THE BUG THIS FIXES, reported as "sound doesn't play automatically, I have
   * to switch it off and on again":
   *
   * `ctx.resume()` returns a PROMISE. The old code called it and immediately
   * read `ctx.state`, which is still 'suspended' at that instant because the
   * resume has not settled. So on the very first gesture `unlocked` stayed
   * false, `ready` stayed false, and every sound after it was dropped by the
   * `if (!ready) return` guard in tone().
   *
   * The second gesture worked, because by then the resume had completed in the
   * background and ctx.state genuinely was 'running'. That is exactly the
   * reported symptom: it is silent until you toggle something, and the toggle
   * is not what fixed it - the SECOND gesture was.
   *
   * The fix is to wait for the resume to settle. The gesture requirement is
   * satisfied by the fact that the call happens INSIDE a gesture handler; the
   * await does not need to be synchronous, only the request does.
   */
  function unlock() {
    if (!ensureContext()) return false;
    if (unlocked) return true;

    function finish() {
      if (ctx && ctx.state === 'running') {
        primeSilently();
        unlocked = true;
        ready = true;
      }
      return unlocked;
    }

    if (ctx.state === 'running') return finish();

    // Resume returns a promise on every modern browser. Wait for it, and also
    // re-check on the following tick as a belt-and-braces for Safari, which
    // has been known to report 'running' one microtask later than it acts.
    try {
      var p = ctx.resume();
      if (p && typeof p.then === 'function') {
        p.then(finish).catch(function () {});
      }
    } catch (e) {}
    finish();
    return unlocked;
  }

  /* -------------------------------------------------------------- helpers -- */

  function now() { return ctx ? ctx.currentTime : 0; }

  // One shaped note. `type` is a waveform, `f` the frequency, `at` the offset
  // in seconds from now, `dur` the length, `peak` the loudness at attack.
  function tone(o) {
    if (!pref.sound || !ctx) return;

    /* A SOUND ASKED FOR BEFORE THE FIRST TAP.
     *
     * The page fires cues while it is being set up - the briefing card opening,
     * a music sting, the level chime on arrival. Before the first gesture the
     * audio context is not allowed to run, and the old `if (!ready) return`
     * dropped those cues forever. Worse, it did not RETRY: the context stayed
     * un-primed, so the next cue after the gesture was the first one anybody
     * heard.
     *
     * Now a cue arriving early asks for an unlock instead of vanishing. On a
     * browser that allows it (Chrome/Firefox after any prior interaction, and
     * any context already resumed) the sound plays; on one that genuinely
     * requires a gesture it is still dropped, because there is nothing honest
     * to do about it - but the context is primed so the NEXT cue is heard.
     *
     * This is not autoplay: no sound is invented, and nothing plays that the
     * game did not already ask for.
     */
    if (!ready) {
      unlock();
      if (!ready) return;
    }
    if (ctx.state === 'suspended') resumeIfNeeded();
    var t0 = now() + (o.at || 0);
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t0);
    if (o.glide) {
      // A small downward or upward glide is what stops a blip sounding like a
      // UI beep and starts it sounding like an instrument.
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, o.glide), t0 + o.dur);
    }
    var peak = Math.max(0.0001, Math.min(0.9, o.peak || 0.2));
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + (o.attack || 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + o.dur + 0.02);
  }

  // Filtered noise burst - used sparingly for the "thud" of a wrong answer and
  // the air of a particle pop. Kept low so it never hisses.
  function noise(o) {
    if (!ready || !pref.sound || !ctx) return;
    var dur = o.dur || 0.12;
    var t0 = now() + (o.at || 0);
    var n = Math.floor(ctx.sampleRate * dur);
    var buf = ctx.createBuffer(1, n, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = ctx.createBufferSource();
    src.buffer = buf;
    var f = ctx.createBiquadFilter();
    f.type = o.filter || 'lowpass';
    f.frequency.setValueAtTime(o.f || 900, t0);
    var g = ctx.createGain();
    g.gain.setValueAtTime(o.peak || 0.12, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0);
  }

  /* --------------------------------------------------------- the palette -- */
  /* Each name is a *meaning*, not a file. Call sites say play('correct') and
   * never think about frequencies, so the palette can be retuned in one place.
   *
   * Levels of intensity are deliberate and are the whole point of restraint:
   *   tap      - almost nothing. A dry click so the letter feels picked up.
   *   correct  - a two-note rise. The workhorse sound; heard hundreds of times
   *              per session, so it must never become annoying.
   *   bonus    - brighter and higher than correct, because discovering a word
   *              the game did not ask for is the joyful moment in a Connect
   *              level and should be audibly *better* than compliance.
   *   combo    - a short rising arpeggio whose top note rises with the streak.
   *   wrong    - a soft, short, low thud. NOT a harsh buzzer: punishing sound
   *              teaches players to stop trying.
   *   unlock   - a small brass-ish swell: the level gate opening.
   *   level    - the full celebration: five notes, longer tail.
   *   daily    - a distinct, calmer three-note motif so the daily ritual has an
   *              identity of its own.
   */

  var SCALE = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16]; // major scale degrees, semitones
  var ROOT = 523.25; // C5

  // Each game gets its own pitch centre and timbre, so a player can tell which
  // game they are in with their eyes shut. This is the cheapest possible form
  // of audio identity: three numbers, no extra downloads.
  var VOICE_SETS = {
    connect:   { root: 523.25, lead: 'sine',     body: 'triangle' }, // bright
    detective: { root: 440.00, lead: 'triangle', body: 'sine' },     // muted
    clash:     { root: 587.33, lead: 'square',   body: 'sawtooth' }, // sharp
    menu:      { root: 392.00, lead: 'sine',     body: 'sine' },     // calm
  };
  var voices = VOICE_SETS.menu;

  function semi(n) { return voices.root * Math.pow(2, n / 12); }

  function setGame(name) {
    if (VOICE_SETS[name]) voices = VOICE_SETS[name];
    pref.theme = name;
    var M = window.BRYMEMusic;
    if (M && pref.music) M.setTheme(name);
  }

  var VOICES = {
    /* A letter pick-up. Two very short partials rather than one, which is what
     * separates a "tick" from a "click". Peak is 0.10 because this fires
     * dozens of times a minute. */
    tap: function () {
      tone({ f: 1180, dur: 0.045, type: voices.body, peak: 0.085 });
      tone({ f: 1760, dur: 0.03, type: 'sine', peak: 0.03, at: 0.004 });
    },

    /* A required word. Root, fifth, octave - a triad, not an interval, because
     * a triad reads as "resolved" and an interval reads as "unfinished". */
    correct: function () {
      tone({ f: semi(4), dur: 0.11, type: voices.lead, peak: 0.17 });
      tone({ f: semi(7), dur: 0.13, type: voices.lead, peak: 0.15, at: 0.05 });
      tone({ f: semi(11), dur: 0.22, type: 'sine', peak: 0.13, at: 0.10 });
    },

    /* A bonus word: same shape, brighter voicing, plus a shimmer an octave up.
     * Deliberately audibly BETTER than `correct` without being a fanfare. */
    bonus: function () {
      tone({ f: semi(7), dur: 0.09, type: voices.lead, peak: 0.17 });
      tone({ f: semi(11), dur: 0.10, type: voices.lead, peak: 0.15, at: 0.05 });
      tone({ f: semi(14), dur: 0.20, type: voices.lead, peak: 0.13, at: 0.10 });
      tone({ f: semi(23), dur: 0.30, type: 'sine', peak: 0.06, at: 0.14 });
      noise({ f: 5200, dur: 0.16, peak: 0.018, at: 0.10, filter: 'highpass' });
    },

    /* A combo. The top note climbs with the streak, so the pitch is
     * information: a player hears how well they are doing. */
    combo: function (step) {
      var s2 = Math.max(0, Math.min(8, step || 0));
      tone({ f: semi(SCALE[s2]), dur: 0.08, type: voices.lead, peak: 0.16 });
      tone({ f: semi(SCALE[s2] + 7), dur: 0.09, type: voices.lead, peak: 0.13, at: 0.045 });
      tone({ f: semi(SCALE[s2] + 12), dur: 0.24, type: 'sine', peak: 0.11, at: 0.09 });
    },

    /* Wrong. A soft falling third with a filtered thump underneath. NOT a
     * buzzer: the research is clear that punishing sounds teach players to stop
     * trying, and this game is supposed to teach vocabulary. */
    wrong: function () {
      tone({ f: 233, dur: 0.17, type: voices.body, peak: 0.15, glide: 175 });
      tone({ f: 175, dur: 0.20, type: 'sine', peak: 0.11, at: 0.05, glide: 140 });
      noise({ f: 380, dur: 0.09, peak: 0.04 });
    },

    deselect: function () {
      tone({ f: 700, dur: 0.04, type: voices.body, peak: 0.055, glide: 520 });
    },

    tick: function () {
      tone({ f: 1400, dur: 0.025, type: 'square', peak: 0.022 });
    },

    /* The last three seconds. Two notes, quiet, and it stops rather than
     * nagging - a repeating alarm under time pressure is the single most
     * stressful thing a quiz can do. */
    hurry: function () {
      tone({ f: semi(9), dur: 0.07, type: 'sine', peak: 0.07 });
      tone({ f: semi(7), dur: 0.09, type: 'sine', peak: 0.06, at: 0.09 });
    },

    /* The gate opening. A rising fifth with a slow tail - the shortest sound
     * that still means "something has changed permanently". */
    unlock: function () {
      tone({ f: semi(0), dur: 0.16, type: voices.body, peak: 0.10 });
      tone({ f: semi(7), dur: 0.34, type: voices.lead, peak: 0.15, at: 0.09 });
      tone({ f: semi(12), dur: 0.50, type: 'sine', peak: 0.10, at: 0.17 });
    },

    /* Level complete. Five notes and a shimmer tail - the largest thing in the
     * product, and it happens once per level rather than once per action. */
    level: function () {
      [0, 4, 7, 11, 14].forEach(function (n, i) {
        tone({ f: semi(n), dur: 0.36, type: voices.lead, peak: 0.15, at: i * 0.082 });
      });
      tone({ f: semi(19), dur: 0.70, type: 'sine', peak: 0.09, at: 0.42 });
      tone({ f: semi(26), dur: 0.80, type: 'sine', peak: 0.04, at: 0.50 });
      noise({ f: 2600, dur: 0.34, peak: 0.026, at: 0.02, filter: 'highpass' });
    },

    /* The daily. A distinct four-note motif, calmer and lower than `level`, so
     * the daily ritual has its own identity rather than borrowing the
     * campaign's. */
    daily: function () {
      [ -5, 2, 5, 9 ].forEach(function (n, i) {
        tone({ f: semi(n), dur: 0.30, type: voices.lead, peak: 0.13, at: i * 0.135 });
      });
      tone({ f: semi(9), dur: 0.62, type: 'sine', peak: 0.08, at: 0.56 });
    },

    achievement: function () {
      tone({ f: semi(7), dur: 0.12, type: voices.lead, peak: 0.15 });
      tone({ f: semi(12), dur: 0.12, type: voices.lead, peak: 0.15, at: 0.09 });
      tone({ f: semi(16), dur: 0.44, type: 'sine', peak: 0.14, at: 0.18 });
      tone({ f: semi(23), dur: 0.60, type: 'sine', peak: 0.07, at: 0.26 });
    },

    xp: function () {
      tone({ f: semi(12), dur: 0.06, type: 'sine', peak: 0.075 });
    },

    /* A new personal best. A rising glissando plus a chime: the only time a
     * player hears this in a session, so it can afford to be distinctive. */
    record: function () {
      for (var i = 0; i < 5; i++) {
        tone({ f: semi(i * 4), dur: 0.14, type: voices.lead, peak: 0.12, at: i * 0.055 });
      }
      tone({ f: semi(20), dur: 0.55, type: 'sine', peak: 0.10, at: 0.30 });
    },

    /* Page-level: the sound controls themselves. Deliberately the plainest
     * thing here, because it must not sound like a reward. */
    ui: function () {
      tone({ f: 880, dur: 0.03, type: 'sine', peak: 0.04 });
    },
  };

  function play(name, arg) {
    if (!pref.sound) return;
    if (!ensureContext()) return;
    if (!ready) {
      // A gesture has not happened yet. Try once - it is legal only if we are
      // genuinely inside a handler - and otherwise stay silent.
      if (!unlock()) return;
    }
    var v = VOICES[name];
    if (!v) return;
    try { v(arg); } catch (e) { /* audio must never break gameplay */ }
  }

  /* --------------------------------------------------------------- music -- */
  /* The score lives in assets/play-music.js - a separate file because it is a
   * much bigger idea than "noise when something happens", and because a page
   * that only needs effects should not pay for a harmony engine.
   *
   * This module owns the SWITCH; play-music.js owns the sound. Keeping the
   * switch here means the preference, the volume and the autoplay rules stay in
   * one place rather than being re-implemented per game.
   */

  function musicEngine() { return window.BRYMEMusic || null; }

  function startMusic() {
    var M = musicEngine();
    if (!M || !ensureContext()) return false;
    if (!unlock()) return false;
    if (typeof M.setLevel === 'function') M.setLevel(pref.musicVolume);
    var ok = M.start(pref.theme || detectTheme(), ctx, musicBus, pref.musicVolume);
    return ok;
  }

  function stopMusic() {
    var M = musicEngine();
    if (M) M.stop();
  }

  /* Which theme? Chosen by the page, not for it: each game sets its own with
   * BRYMESound.setGame(), and this is only the fallback. */
  function detectTheme() {
    var p = location.pathname;
    if (p.indexOf('word-connect') !== -1) return 'connect';
    if (p.indexOf('word-detective') !== -1) return 'detective';
    if (p.indexOf('vocabulary-clash') !== -1) return 'clash';
    return 'menu';
  }

  /* ----------------------------------------------------------- preferences -- */

  function setSound(on) {
    pref.sound = !!on;
    writePref();
    if (pref.sound) {
      unlock();
      play('tap');
    }
    return pref.sound;
  }

  function setMusic(on) {
    pref.music = !!on;
    writePref();
    if (pref.music) startMusic(); else stopMusic();
    return pref.music;
  }

  /* Music has its own level. A player who wants a quiet bed under the game but
   * loud effects should not have to choose one number for both. */
  function setMusicVolume(v) {
    v = Math.max(0, Math.min(1, Number(v)));
    if (!isFinite(v)) v = 0.5;
    pref.musicVolume = v;
    writePref();
    if (musicBus && ctx) {
      try {
        musicBus.gain.setValueAtTime(musicBus.gain.value, now());
        musicBus.gain.linearRampToValueAtTime(v, now() + 0.1);
      } catch (e) { musicBus.gain.value = v; }
    }
    return pref.musicVolume;
  }

  function setVolume(v) {
    v = Math.max(0, Math.min(1, Number(v)));
    if (!isFinite(v)) v = 0.7;
    pref.volume = v;
    writePref();
    if (master && ctx) {
      try {
        master.gain.setValueAtTime(master.gain.value, now());
        master.gain.linearRampToValueAtTime(v, now() + 0.08);
      } catch (e) { master.gain.value = v; }
    }
    return pref.volume;
  }

  function prefs() {
    return {
      sound: pref.sound, music: pref.music,
      volume: pref.volume, musicVolume: pref.musicVolume,
      theme: pref.theme || detectTheme(),
    };
  }

  /* ------------------------------------------------------------- haptics -- */
  /* navigator.vibrate is Chromium-on-Android only. Safari has never shipped it
   * and the old "hidden switch" Taptic trick was closed in iOS 26.5. So this
   * is a genuine enhancement on Android and a guaranteed no-op on iPhone -
   * it is never load-bearing, and nothing in the UI claims it works. */

  var HAPTIC = {
    tap: 8,
    correct: [12],
    bonus: [10, 40, 14],
    wrong: [26],
    level: [14, 50, 14, 50, 26],
  };

  function haptic(name) {
    if (!pref.sound) return false; // one switch governs "feedback" as a whole
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false;
    var p = HAPTIC[name];
    if (!p) return false;
    try { return !!navigator.vibrate(p); } catch (e) { return false; }
  }

  /* ---------------------------------------------------------------- wiring -- */

  // Unlock audio on the first genuine gesture. pointerup/touchend/click/keydown
  // are the events that carry user activation on touch; pointerdown and
  // touchstart do not. Nothing is played here beyond a silent buffer.
  function attachUnlock() {
    var events = ['pointerup', 'touchend', 'click', 'keydown'];
    function once() {
      if (unlock()) {
        events.forEach(function (e) { document.removeEventListener(e, once, true); });
        // If music was left on from a previous session, honour it now that we
        // are allowed to make sound.
        // THE BUG: this read `musicTimer`, which was never declared anywhere.
        // Referencing it threw a ReferenceError inside the unlock handler, so
        // the whole auto-start path died silently - meaning music NEVER began
        // on a first gesture. It only ever played if the player found the
        // Music toggle and pressed it, which takes a different code path.
        //
        // Ask the engine whether it is already running instead of consulting a
        // variable that does not exist.
        var _M = musicEngine();
        if (pref.music && _M && !_M.isPlaying()) startMusic();
      }
    }
    events.forEach(function (e) {
      document.addEventListener(e, once, { capture: true, passive: true });
    });
    /* LEAVING THE PAGE SILENCES IT.
     *
     * This handler used to return immediately when the tab was hidden, so the
     * score carried on playing in a background tab or a backgrounded phone -
     * "sound doesn't stop until you close the tab". Now hiding pauses it and
     * coming back resumes it, so nobody has to be told to close anything.
     *
     * pagehide covers the harder case the visibility API misses: actually
     * navigating away or closing, where a fade-out would otherwise be cut off
     * mid-note. */
    document.addEventListener('visibilitychange', function () {
      var M = window.BRYMEMusic;
      if (!M) return;
      if (document.hidden) {
        if (typeof M.pause === 'function') M.pause();
        return;
      }
      if (ctx && ctx.state !== 'running') resumeIfNeeded();
      // A backgrounded tab throttles timers, so the score can stall. Resume it
      // rather than waiting for the next interval.
      if (typeof M.resume === 'function' && M.resume()) return;
      M.resumeIfNeeded();
      if (pref.music && !M.isPlaying()) startMusic();
    });

    window.addEventListener('pagehide', function () {
      var M = window.BRYMEMusic;
      if (M) M.stop();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', attachUnlock);
  } else {
    attachUnlock();
  }

  window.BRYMESound = {
    play: play,
    setGame: setGame,
    unlock: unlock,
    haptic: haptic,
    setSound: setSound,
    setMusic: setMusic,
    setVolume: setVolume,
    setMusicVolume: setMusicVolume,
    prefs: prefs,
    isReady: function () { return ready; },
  };
})();
