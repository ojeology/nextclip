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
  var pref = { sound: true, music: false, volume: 0.7 };

  function readPref() {
    try {
      var raw = window.localStorage.getItem(PREF_KEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return;
      if (typeof o.sound === 'boolean') pref.sound = o.sound;
      if (typeof o.music === 'boolean') pref.music = o.music;
      if (typeof o.volume === 'number' && o.volume >= 0 && o.volume <= 1) pref.volume = o.volume;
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
    musicBus.gain.value = 0;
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

  function unlock() {
    if (!ensureContext()) return false;
    resumeIfNeeded();
    if (ctx.state === 'running') {
      primeSilently();
      unlocked = true;
      ready = true;
    }
    return unlocked;
  }

  /* -------------------------------------------------------------- helpers -- */

  function now() { return ctx ? ctx.currentTime : 0; }

  // One shaped note. `type` is a waveform, `f` the frequency, `at` the offset
  // in seconds from now, `dur` the length, `peak` the loudness at attack.
  function tone(o) {
    if (!ready || !pref.sound || !ctx) return;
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

  function semi(n) { return ROOT * Math.pow(2, n / 12); }

  var VOICES = {
    tap: function () {
      tone({ f: 880, dur: 0.05, type: 'triangle', peak: 0.10 });
    },

    correct: function () {
      tone({ f: semi(4), dur: 0.10, type: 'sine', peak: 0.20 });
      tone({ f: semi(9), dur: 0.16, type: 'sine', peak: 0.16, at: 0.055 });
    },

    bonus: function () {
      tone({ f: semi(7), dur: 0.09, type: 'triangle', peak: 0.18 });
      tone({ f: semi(11), dur: 0.10, type: 'triangle', peak: 0.16, at: 0.05 });
      tone({ f: semi(14), dur: 0.22, type: 'sine', peak: 0.15, at: 0.10 });
    },

    // `step` lets one sound ride the streak instead of needing ten files.
    combo: function (step) {
      var s = Math.max(0, Math.min(9, step || 0));
      tone({ f: semi(SCALE[s]), dur: 0.09, type: 'sine', peak: 0.18 });
      tone({ f: semi(SCALE[Math.min(9, s + 2)]), dur: 0.18, type: 'sine', peak: 0.14, at: 0.06 });
    },

    wrong: function () {
      tone({ f: 196, dur: 0.16, type: 'sine', peak: 0.17, glide: 140 });
      noise({ f: 420, dur: 0.10, peak: 0.05 });
    },

    deselect: function () {
      tone({ f: 620, dur: 0.04, type: 'triangle', peak: 0.06 });
    },

    tick: function () {
      tone({ f: 1200, dur: 0.03, type: 'square', peak: 0.03 });
    },

    unlock: function () {
      tone({ f: semi(0), dur: 0.14, type: 'sawtooth', peak: 0.06 });
      tone({ f: semi(7), dur: 0.30, type: 'triangle', peak: 0.14, at: 0.08 });
    },

    level: function () {
      var seq = [0, 4, 7, 11, 14];
      for (var i = 0; i < seq.length; i++) {
        tone({ f: semi(seq[i]), dur: 0.34, type: 'sine', peak: 0.17, at: i * 0.085 });
      }
      tone({ f: semi(19), dur: 0.55, type: 'sine', peak: 0.10, at: 0.44 });
      noise({ f: 2400, dur: 0.28, peak: 0.03, at: 0.02, filter: 'highpass' });
    },

    daily: function () {
      tone({ f: semi(-5), dur: 0.20, type: 'sine', peak: 0.14 });
      tone({ f: semi(2), dur: 0.22, type: 'sine', peak: 0.13, at: 0.13 });
      tone({ f: semi(9), dur: 0.40, type: 'sine', peak: 0.12, at: 0.26 });
    },

    achievement: function () {
      tone({ f: semi(7), dur: 0.12, type: 'triangle', peak: 0.16 });
      tone({ f: semi(12), dur: 0.12, type: 'triangle', peak: 0.16, at: 0.09 });
      tone({ f: semi(16), dur: 0.40, type: 'sine', peak: 0.15, at: 0.18 });
    },

    xp: function () {
      tone({ f: semi(12), dur: 0.07, type: 'sine', peak: 0.09 });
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
  /* Ambient music is a slow, quiet, deliberately sparse arpeggio. It is OFF by
   * default and only fades in when the player turns it on - the research is
   * clear that unexpected audio is worse than none, and this also sidesteps
   * every autoplay rule cleanly.
   *
   * It is generated, not streamed: 0 bytes, and it can loop forever without a
   * seam because there is no loop point. */

  var musicTimer = null;
  var musicStep = 0;
  var MELODY = [0, 4, 7, 4, 9, 7, 4, 2]; // bar-long figure over the root

  function musicTick() {
    if (!pref.music || !ctx || ctx.state !== 'running') return;
    var n = MELODY[musicStep % MELODY.length];
    var t = now();
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = semi(n - 12);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.055, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.7);
    osc.connect(g); g.connect(musicBus);
    osc.start(t); osc.stop(t + 1.8);

    // A low drone every other bar gives it a floor instead of floating.
    if (musicStep % 8 === 0) {
      var d = ctx.createOscillator();
      var dg = ctx.createGain();
      d.type = 'sine';
      d.frequency.value = semi(-24);
      dg.gain.setValueAtTime(0.0001, t);
      dg.gain.exponentialRampToValueAtTime(0.045, t + 1.2);
      dg.gain.exponentialRampToValueAtTime(0.0001, t + 3.6);
      d.connect(dg); dg.connect(musicBus);
      d.start(t); d.stop(t + 3.7);
    }
    musicStep++;
  }

  function startMusic() {
    if (musicTimer) return;
    if (!ensureContext()) return;
    unlock();
    if (ctx.state !== 'running') return; // will start on next gesture via retry
    musicBus.gain.cancelScheduledValues(now());
    musicBus.gain.setValueAtTime(0.0001, now());
    musicBus.gain.exponentialRampToValueAtTime(1, now() + 2.5);
    musicTick();
    musicTimer = window.setInterval(musicTick, 1800);
  }

  function stopMusic() {
    if (musicTimer) {
      window.clearInterval(musicTimer);
      musicTimer = null;
    }
    if (ctx && musicBus) {
      try {
        musicBus.gain.cancelScheduledValues(now());
        musicBus.gain.setValueAtTime(musicBus.gain.value, now());
        musicBus.gain.exponentialRampToValueAtTime(0.0001, now() + 0.6);
      } catch (e) {}
    }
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
    return { sound: pref.sound, music: pref.music, volume: pref.volume };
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
        if (pref.music && !musicTimer) startMusic();
      }
    }
    events.forEach(function (e) {
      document.addEventListener(e, once, { capture: true, passive: true });
    });
    // Coming back from the background can leave the context interrupted.
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && ctx && ctx.state !== 'running') resumeIfNeeded();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', attachUnlock);
  } else {
    attachUnlock();
  }

  window.BRYMESound = {
    play: play,
    unlock: unlock,
    haptic: haptic,
    setSound: setSound,
    setMusic: setMusic,
    setVolume: setVolume,
    prefs: prefs,
    isReady: function () { return ready; },
  };
})();
