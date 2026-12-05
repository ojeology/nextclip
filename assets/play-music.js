/* BRYME Music — a generative score, not a loop.
 *
 * WHY GENERATIVE
 * --------------
 * A licensed music track is 1-3 MB. play-data.js is 103 KB compressed and most
 * of our players are on metered Nigerian mobile data, so shipping an MP3 to
 * every visitor is not a trade we are willing to make. Synthesising the score
 * costs **zero download bytes** and has a second, larger advantage: a loop
 * betrays itself. After eight bars the ear learns the seam and the music stops
 * being atmosphere and becomes a countdown. A generative score never repeats,
 * so it can play for an hour without fatigue.
 *
 * WHAT MAKES IT MUSIC RATHER THAN NOTES
 * -------------------------------------
 * Four things, and all four matter:
 *
 *  1. A KEY AND A MODE. Each game has its own, so the three games feel like
 *     siblings rather than one game in three skins.
 *  2. A CHORD PROGRESSION with real voice-leading. Not random notes from a
 *     scale - a sequence of actual chords (see THEMES), each voiced from the
 *     previous one with minimal movement so the harmony never lurches.
 *  3. A MELODY THAT IS GENERATED, NOT RANDOM. A random note from the scale is
 *     noise. This picks from the chord tones of the current bar, prefers
 *     stepwise motion from the previous note, and repeats the previous pitch
 *     about a quarter of the time - repetition is what makes a phrase sound
 *     composed.
 *  4. A BASS AND A PAD with different rhythms, so the texture has depth rather
 *     than being three copies of the same pluck.
 *
 * WHY IT STILL DOES NOT ANNOY
 * ---------------------------
 * Every layer is quiet (the whole mix peaks around -20 dBFS relative to the
 * effects), the density is deliberately low - roughly two melody notes per
 * second - and there is a long, slow filter sweep so the timbre keeps drifting.
 * Research on game audio is consistent that music should sit *under* the sound
 * effects, never compete with them, and that a busy loop is the fastest way to
 * make a player reach for the mute button.
 *
 * AUTOPLAY
 * --------
 * Nothing here starts on load. It requires an explicit gesture (the Music
 * toggle), and it re-checks the AudioContext state on every bar so that a
 * suspended context after backgrounding does not silently stop the score.
 */
(function () {
  'use strict';

  var ctx = null;
  var master = null;
  var bus = null;          // music bus, separate from effects
  var timer = null;
  var bar = 0;
  var theme = null;
  var lastMelody = null;
  var running = false;

  // Volume is deliberately low. These are relative to a 0..1 master.
  /* LEVELS. Rising the melody a little and the pad a little, because the
   * percussion adds energy that the sustained voices have to balance against;
   * without this the shaker reads as a click track sitting ON the music rather
   * than in it. Everything is still far below the effects. */
  var MIX = { melody: 0.085, bass: 0.060, pad: 0.030 };

  /* ------------------------------------------------------------- theory -- */
  // Semitone offsets from the root.
  var NOTE = {
    C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8,
    A: 9, 'A#': 10, B: 11,
  };

  // Chord shapes as semitone offsets, plus a name for readability.
  var CHORD = {
    maj: [0, 4, 7],
    min: [0, 3, 7],
    sus2: [0, 2, 7],
    sus4: [0, 5, 7],
    maj7: [0, 4, 7, 11],
    min7: [0, 3, 7, 10],
    add9: [0, 4, 7, 14],
    min9: [0, 3, 7, 10, 14],
    six: [0, 4, 7, 9],
  };

  function hz(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

  // Root MIDI note for a key name. C4 = 60.
  function rootMidi(key) {
    var n = NOTE[key];
    return 48 + (n === undefined ? 0 : n);   // C3 region: warm, never shrill
  }

  /* -------------------------------------------------------------- themes -- */
  /* One per game, chosen for the game's temperament rather than at random:
   *
   *   connect   D major - open, bright, a little folksy. Connect is the
   *             exploration game; major with suspended chords keeps it from
   *             sounding sugary.
   *   detective D minor with a raised 6th - the "one clue at a time" register.
   *             Minor but not gloomy; the dorian mode is curious rather than sad.
   *   clash     A minor, faster, with a driving bass. Clash is the only timed
   *             game, so its theme is the only one with forward motion.
   *   menu      F major, slowest - the landing page should feel like a room
   *             rather than a game already in progress.
   */
  /* EACH THEME IS NOW TWO SECTIONS, NOT ONE LOOP.
   *
   * The old score had a single eight-bar progression per game and cycled it
   * forever. The layers above it were generative, so no two bars were identical
   * - but the HARMONY still came back to the same eight chords every ~25
   * seconds, and that is the part the ear latches onto. Eight bars is about the
   * point where a loop becomes a countdown.
   *
   * So each theme now has an A and a B section. A is the home progression; B
   * is a related but different one that starts from where A left off. They
   * alternate every sixteen bars, so the full harmonic cycle is ~100 seconds
   * before anything repeats, and the B section gives the music somewhere to go.
   *
   * `percussion` is a per-theme flag, not a global: a shaker suits a quiz and
   * would ruin the Detective's study. `swing` pushes the off-beats slightly late
   * for the two faster themes, which is most of the difference between "notes
   * in time" and "a groove".
   */
  var THEMES = {
    connect: {
      key: 'D',
      bpm: 76,
      progression: [
        ['D', 'maj'], ['A', 'sus4'], ['B', 'min'], ['G', 'maj7'],
        ['D', 'maj'], ['A', 'sus2'], ['G', 'maj'], ['A', 'sus4'],
      ],
      // B section: starts on the relative minor, lifts through F#m, resolves
      // back to D. Same key, different place.
      progressionB: [
        ['B', 'min'], ['G', 'maj7'], ['D', 'maj'], ['A', 'sus2'],
        ['F#', 'min'], ['G', 'maj'], ['A', 'sus4'], ['D', 'maj'],
      ],
      melodyLow: 62, melodyHigh: 79,   // D4..G5
      bassOct: -24, padOct: 0,
      percussion: 'soft',
      swing: 0.03,
    },
    detective: {
      key: 'D',
      bpm: 62,
      progression: [
        ['D', 'min'], ['B', 'min7'], ['G', 'min'], ['A', 'min7'],
        ['D', 'min'], ['F', 'maj'], ['G', 'min'], ['A', 'sus4'],
      ],
      // B section: the same darkness, one step further out - a flat-VII
      // (C major) is the classic noir move and it never appears in A.
      progressionB: [
        ['D', 'min'], ['C', 'maj'], ['B', 'min7'], ['A', 'min7'],
        ['G', 'min'], ['D', 'min'], ['E', 'dim'], ['A', 'sus4'],
      ],
      melodyLow: 60, melodyHigh: 74,
      bassOct: -24, padOct: 0,
      percussion: 'none',        // a study, not a dancefloor
      swing: 0,
    },
    clash: {
      key: 'A',
      bpm: 96,
      progression: [
        ['A', 'min'], ['F', 'maj'], ['C', 'maj'], ['G', 'maj'],
        ['A', 'min'], ['F', 'maj'], ['D', 'min'], ['E', 'maj'],
      ],
      // B section: the lift you hear in quiz shows - it pushes to the relative
      // major (C) and ends on the dominant so A feels like a return.
      progressionB: [
        ['F', 'maj'], ['C', 'maj'], ['G', 'maj'], ['A', 'min'],
        ['D', 'min'], ['E', 'maj'], ['F', 'maj'], ['E', 'maj'],
      ],
      melodyLow: 64, melodyHigh: 81,
      bassOct: -24, padOct: 0,
      percussion: 'full',
      swing: 0.02,
    },
    menu: {
      key: 'F',
      bpm: 58,
      progression: [
        ['F', 'maj7'], ['D', 'min7'], ['B', 'maj'], ['C', 'add9'],
        ['F', 'maj7'], ['A', 'min7'], ['B', 'maj'], ['C', 'sus4'],
      ],
      progressionB: [
        ['D', 'min7'], ['G', 'min7'], ['C', 'add9'], ['F', 'maj7'],
        ['B', 'maj'], ['C', 'add9'], ['D', 'min7'], ['C', 'sus4'],
      ],
      melodyLow: 65, melodyHigh: 77,
      bassOct: -24, padOct: 0,
      percussion: 'none',
      swing: 0,
    },
  };

  /* --------------------------------------------------------------- output -- */

  function connect(sharedCtx, destination, volume) {
    ctx = sharedCtx;
    master = destination;
    bus = ctx.createGain();
    bus.gain.value = Math.max(0, Math.min(1, volume));
    bus.connect(master);
  }

  /* `level` is the player's music volume, owned by play-sound.js. Every fade
   * has to be multiplied by it: the start() fade used to ramp the bus to 1
   * regardless, so a player who had set music to 20% got a burst at 100% the
   * moment the first bar began. */
  var level = 1;

  function setLevel(v) {
    level = Math.max(0, Math.min(1, Number(v) || 0));
    if (isFinite(level)) applyGain(level);
  }

  function applyGain(mult) {
    if (!bus || !ctx) return;
    var t = ctx.currentTime;
    var target = Math.max(0, Math.min(1, level * mult));
    try {
      bus.gain.cancelScheduledValues(t);
      bus.gain.setValueAtTime(bus.gain.value, t);
      bus.gain.linearRampToValueAtTime(target, t + 0.15);
    } catch (e) {}
  }

  function setVolume(v) { applyGain(v); }

  // One shaped voice. `harmonic` selects the timbre, which is what stops every
  // layer sounding like the same instrument.
  function voice(o) {
    if (!ctx || ctx.state !== 'running') return;
    var t0 = ctx.currentTime + (o.at || 0);
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    var filt = ctx.createBiquadFilter();

    osc.type = o.type || 'sine';
    osc.frequency.value = o.f;
    if (o.detune) osc.detune.value = o.detune;

    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(o.cutoff || 2600, t0);
    filt.Q.value = o.q || 0.6;

    var peak = Math.max(0.0001, o.gain);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + (o.attack || 0.02));
    if (o.sustain) {
      g.gain.setValueAtTime(peak, t0 + o.attack + o.sustain);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);

    /* OVERTONE. A bare sine is pure but thin - it has no body, which is why
     * the melody sat on top of the mix rather than in it. Adding one quiet
     * partial an octave up at -14 dB gives the note a reed-like warmth without
     * turning it into a synth lead or costing a second audible voice. Only the
     * timbres that ask for it get it. */
    if (o.overtone) {
      var h2 = ctx.createOscillator();
      var g2 = ctx.createGain();
      h2.type = 'sine';
      h2.frequency.value = o.f * 2;
      g2.gain.setValueAtTime(0.0001, t0);
      g2.gain.exponentialRampToValueAtTime(peak * o.overtone, t0 + (o.attack || 0.02));
      g2.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
      h2.connect(filt);
      g2.connect(g);
      h2.start(t0);
      h2.stop(t0 + o.dur + 0.05);
    }

    osc.connect(filt);
    filt.connect(g);
    g.connect(bus);
    osc.start(t0);
    osc.stop(t0 + o.dur + 0.05);
  }

  /* --------------------------------------------------------------- voice -- */

  // Pick a melody note. Chord tones only, stepwise preferred, with an explicit
  // bias toward repeating the last pitch so phrases sound intended.
  function pickMelody(chordTones, low, high) {
    var pool = [];
    chordTones.forEach(function (n) {
      for (var oct = -12; oct <= 12; oct += 12) {
        var m = n + oct;
        if (m >= low && m <= high) pool.push(m);
      }
    });
    if (!pool.length) return low;
    pool.sort(function (a, b) { return a - b; });

    if (lastMelody !== null && Math.random() < 0.26) return lastMelody;

    if (lastMelody === null) {
      return pool[Math.floor(Math.random() * pool.length)];
    }

    // Prefer the nearest chord tone to the last note. A random jump is what
    // makes generated music sound like a ringtone.
    pool.sort(function (a, b) {
      return Math.abs(a - lastMelody) - Math.abs(b - lastMelody);
    });
    var window_ = Math.min(3, pool.length);
    return pool[Math.floor(Math.random() * window_)];
  }

  /* ---------------------------------------------------------- percussion -- */
  /* Noise burst, filtered. A shaker is just filtered noise with a fast decay,
   * so it costs one buffer and no samples - still zero download bytes.
   *
   * This is what the score was missing most. Bass, pad and melody are all
   * sustained voices, so without a transient the music had no pulse and no
   * sense of tempo, which is most of why it read as "background hum" rather
   * than music. */
  var noiseBuf = null;
  function noise() {
    if (!ctx) return null;
    if (noiseBuf) return noiseBuf;
    var len = Math.floor(ctx.sampleRate * 0.25);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }

  function perc(o) {
    if (!ctx || ctx.state !== 'running') return;
    var buf = noise();
    if (!buf) return;
    var t0 = ctx.currentTime + (o.at || 0);
    var src = ctx.createBufferSource();
    src.buffer = buf;
    var filt = ctx.createBiquadFilter();
    filt.type = o.type || 'highpass';
    filt.frequency.value = o.freq || 3000;
    filt.Q.value = o.q || 0.7;
    var g = ctx.createGain();
    var peak = Math.max(0.0001, o.gain);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.dur || 0.09));
    src.connect(filt); filt.connect(g); g.connect(bus);
    src.start(t0);
    src.stop(t0 + (o.dur || 0.09) + 0.02);
  }

  /* ----------------------------------------------------------------- bar -- */

  function playBar() {
    if (!running || !ctx) return;
    if (ctx.state !== 'running') return;      // suspended; the tick will retry

    var th = THEMES[theme] || THEMES.connect;

    /* WHICH SECTION ARE WE IN?
     *
     * Sixteen bars of A, sixteen of B, alternating. Sixteen rather than eight
     * because eight is exactly the length of a progression - switching at the
     * seam would feel arbitrary. Sixteen lets the ear settle into A before B
     * arrives, which is what makes the change feel like a move rather than a
     * mistake.
     */
    var SECTION_BARS = 16;
    var inB = Math.floor(bar / SECTION_BARS) % 2 === 1;
    var prog = (inB && th.progressionB) ? th.progressionB : th.progression;
    var step = prog[bar % prog.length];
    var root = rootMidi(th.key) + (NOTE[step[0]] - NOTE[th.key]);
    var shape = CHORD[step[1]] || CHORD.maj;
    var chordTones = shape.map(function (s) { return root + s; });

    var beat = 60 / th.bpm;            // seconds per beat
    var barsToNext = 4;                // 4 beats per bar

    // --- pad: the whole chord, held across the bar, quietly ---
    chordTones.slice(0, 4).forEach(function (n, i) {
      voice({
        f: hz(n + 12), dur: beat * barsToNext * 0.96,
        gain: MIX.pad, attack: 0.55, type: 'sine',
        detune: (i - 1.5) * 4,
      });
    });

    // --- bass: root on beat 1, fifth on beat 3 ---
    voice({ f: hz(root + th.bassOct), dur: beat * 1.6, gain: MIX.bass,
            attack: 0.03, type: 'triangle', cutoff: 420 });
    voice({ f: hz(root + th.bassOct + 7), dur: beat * 1.4, gain: MIX.bass * 0.8,
            at: beat * 2, attack: 0.03, type: 'triangle', cutoff: 420 });

    // --- melody: two or three notes per bar, on the beat, occasionally
    //     anticipated by an eighth note so the rhythm is not mechanical ---
    var hits = [0, 2, 3];
    if (Math.random() < 0.35) hits = [0, 1.5, 3];
    hits.forEach(function (b) {
      var n = pickMelody(chordTones, th.melodyLow, th.melodyHigh);
      lastMelody = n;
      // SWING: an off-beat melody note lands slightly late. It is a few tens of
      // milliseconds and it is the whole difference between a metronome and a
      // player. Applied only to notes that fall off the half-beat, so the
      // downbeat stays rock solid.
      var off = (b % 1 !== 0) ? (th.swing || 0) : 0;
      voice({
        f: hz(n), dur: beat * (Math.random() < 0.3 ? 0.9 : 1.4),
        gain: MIX.melody * (0.8 + Math.random() * 0.4),
        at: b * beat + off, attack: 0.015, type: 'triangle', cutoff: 3400,
        overtone: 0.20,
      });
    });

    /* --- percussion: the pulse the score did not have ---
     * `soft` is a shaker on the off-beats only, which is the least intrusive
     * thing that still implies tempo. `full` adds a soft kick on 1 and 3 and a
     * shaker on every eighth. Neither is loud enough to compete with the sound
     * effects - the mix for both sits below the pad. */
    if (th.percussion === 'soft') {
      for (var s8 = 0; s8 < 4; s8++) {
        perc({ at: s8 * beat + beat * 0.5, gain: 0.014, freq: 5200, dur: 0.045 });
      }
    } else if (th.percussion === 'full') {
      // shaker on every eighth, accenting the off-beats
      for (var s9 = 0; s9 < 8; s9++) {
        perc({
          at: s9 * beat * 0.5 + ((s9 % 2) ? beat * 0.06 : 0),
          gain: (s9 % 2) ? 0.018 : 0.011, freq: 5600, dur: 0.04,
        });
      }
      // a soft kick on 1 and 3: a low sine thump, not a dance kick
      [0, 2].forEach(function (b2) {
        voice({ f: 58, dur: 0.16, gain: 0.05, attack: 0.004,
                type: 'sine', cutoff: 220 });
      });
    }

    // --- a soft chime an octave up every fourth bar: a tiny bit of sparkle
    //     that marks the phrase without becoming a hook ---
    if (bar % 4 === 3) {
      voice({
        f: hz(chordTones[chordTones.length - 1] + 24),
        dur: beat * 2.2, gain: MIX.melody * 0.35,
        at: beat * 3, attack: 0.01, type: 'sine',
      });
    }

    bar++;
  }

  /* -------------------------------------------------------------- control -- */

  function start(name, sharedCtx, destination, volume) {
    theme = THEMES[name] ? name : 'connect';
    if (sharedCtx) connect(sharedCtx, destination, volume);
    if (!ctx) return false;
    if (ctx.state !== 'running') return false;
    if (running) return true;
    running = true;
    lastMelody = null;
    bar = 0;
    // Fade the bus in rather than starting at full level, which is jarring -
    // and fade to the PLAYER'S level, not to 1.
    bus.gain.cancelScheduledValues(ctx.currentTime);
    bus.gain.setValueAtTime(0.0001, ctx.currentTime);
    applyGain(1);
    playBar();
    var th = THEMES[theme];
    timer = window.setInterval(playBar, (60 / th.bpm) * 4 * 1000);
    return true;
  }

  function stop() {
    running = false;
    wasPlayingBeforeHide = false;
    if (timer) { window.clearInterval(timer); timer = null; }
    if (bus && ctx) {
      var t = ctx.currentTime;
      try {
        bus.gain.cancelScheduledValues(t);
        bus.gain.setValueAtTime(bus.gain.value, t);
        bus.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
      } catch (e) {}
    }
  }

  /* WHEN THE TAB IS HIDDEN THE MUSIC MUST STOP.
   *
   * "Sound doesn't stop until you close the tab" is exactly right: nothing ever
   * told the score to stop when the page went to the background, so a player
   * who switched tabs or apps kept hearing it, and on a phone that is the
   * difference between a game and a nuisance. Browsers throttle timers in a
   * background tab rather than muting it, so it genuinely kept going.
   *
   * pause() is separate from stop() on purpose: it remembers that the score was
   * playing, so coming back resumes it without the player having to notice.
   */
  var wasPlayingBeforeHide = false;

  function pause() {
    if (!running) return;
    wasPlayingBeforeHide = true;
    running = false;
    if (timer) { window.clearInterval(timer); timer = null; }
    if (bus && ctx) {
      try {
        bus.gain.cancelScheduledValues(ctx.currentTime);
        bus.gain.setValueAtTime(bus.gain.value, ctx.currentTime);
        bus.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
      } catch (e) {}
    }
  }

  function resume() {
    if (running || !wasPlayingBeforeHide) return false;
    wasPlayingBeforeHide = false;
    return start(theme, null, null, 1);
  }

  // Called when the page becomes visible again: a suspended context means the
  // score has silently stopped, and the interval alone will not restart it.
  function resumeIfNeeded() {
    if (!running || !ctx) return;
    if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
      try { ctx.resume(); } catch (e) {}
    }
  }

  window.BRYMEMusic = {
    start: start,
    stop: stop,
    setVolume: setVolume,
    setTheme: function (n) {
      if (!THEMES[n]) return;
      var was = running;
      if (was) stop();
      theme = n;
      if (was && ctx) start(n, ctx, master, 1);
    },
    isPlaying: function () { return running; },
    pause: pause,
    resume: resume,
    setLevel: setLevel,
    currentTheme: function () { return theme; },
    themes: Object.keys(THEMES),
    resumeIfNeeded: resumeIfNeeded,
  };
})();
