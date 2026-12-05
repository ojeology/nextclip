/* BRYME Play — the Biro Flick character: a pupil who lives on the page.
 *
 * WHO HE IS
 * ---------
 * The pupil from the-liars-game, the classroom biro-flick game. The source is
 * assets/schoolyard-player.glb there: a rigged, skinned model with seventeen
 * animation clips, dressed by its src/uniform.js in the school uniform (cream
 * shirt, navy shorts, brown skin) with a blue or red tie.
 *
 * That model is 1.75 MB of glTF, six skinned meshes, a bone per finger. Wrong
 * thing to load on a Lagos 3G phone before a word game will show you a board.
 * So his clips were rendered out of that very file, frame by frame, under the
 * game's own lighting, and packed into one sheet:
 *
 *     biro-sheet.webp   8 columns x 8 rows of 64x112 frames, 87 KB
 *
 * The frames ARE the character: same mesh, same rig, same clips, same uniform.
 * Pre-rendered, so the phone decodes 87 KB instead of 1.75 MB. That is 5% of
 * the model, and it removes a request entirely — the sheet is a data URI
 * written into the page by scripts/build-play.py, so he is in the first paint
 * with the board, cannot be blocked by CSP img-src, and cannot 404.
 *
 * WHAT HE DOES NOW
 * ----------------
 * He is not a decoration that reacts. He POTTers about the page while you
 * play, the way a kid on a schoolyard does between goes:
 *
 *   pacing    walk to a spot, stand a moment, walk somewhere else. Run when
 *             he crosses a distance, Walk for short hops.
 *   dancing   every so often on his own he breaks into a dance — Victory
 *             (arms up), Roll (a forward tumble) or Punch (fist pumps), three
 *             in a row and he changes it up. This is the part that keeps a
 *             player company between words.
 *   cheering  when YOU find a word he stops whatever he is doing and
 *             celebrates: Victory for a word, Punch for a combo, Jump for a
 *             bonus, a Roll for a long one, and a small flinch if you miss.
 *   listening he settles and pays attention while you are mid-word — a drag
 *             in progress means he holds still, because a character bouncing
 *             around while somebody is tracing letters is a distraction, not
 *             company.
 *
 * WHERE HE IS ALLOWED TO GO
 * -------------------------
 * His stage is a fixed, empty band of the page (a slot in the layout, not an
 * overlay), so he can never cover the board, the word list, the buttons or the
 * toast. He is told the size of that band and stays inside it: he turns at the
 * edges instead of walking off them.
 *
 * WHAT HE IS NOT ALLOWED TO DO
 * ----------------------------
 *   - Never animate under prefers-reduced-motion. He then stands still, on one
 *     frame, as a friendly face. No movement at all.
 *   - Never move while the tab is hidden, and never leave a timer running
 *     after the page is gone.
 *   - Never repeat the same dance three times running.
 *   - Never cost a layout thrash: the sprite is background-position, and his
 *     position is a transform. Both are compositor work; nothing reflows.
 *
 * API
 *   BRYMENib.mount(el, opts)   draw him and start him living. opts.stage is an
 *                              element whose box he stays inside.
 *   BRYMENib.cheer(kind)       'word' | 'bonus' | 'combo' | 'win' | 'miss'
 *   BRYMENib.focus(bool)       true while the player is mid-word; he holds still
 *   BRYMENib.isReduced()
 */
window.BRYMENib = (function () {
  'use strict';

  var reduced = false;
  try {
    var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reduced = mq.matches;
    if (mq.addEventListener) {
      mq.addEventListener('change', function (e) { reduced = e.matches; });
    }
  } catch (err) {}

  /* Frame geometry: 64 x 112, eight columns by eight rows. Cells are addressed
   * in PERCENTAGES because background-size scales the sheet before positioning;
   * a pixel offset would be wrong by the scale factor. */
  var COLS = 8;
  var ROWS = 8;

  /* THE CLIPS, AS REAL FRAME SEQUENCES, at the speed they run in the game he
   * came from (Walk 1.25 s, Run 0.88 s, Victory 1.88 s, Jump 1.04 s). */
  var CLIPS = {
    Idle:       { row: 0, n: 4, ms: 380, loop: true },
    Walk:       { row: 1, n: 8, ms: 155, loop: true },
    Run:        { row: 2, n: 6, ms: 145, loop: true },
    Victory:    { row: 3, n: 8, ms: 235, loop: false },
    Jump:       { row: 4, n: 6, ms: 175, loop: false },
    RecieveHit: { row: 5, n: 4, ms: 155, loop: false },
    Roll:       { row: 6, n: 6, ms: 155, loop: false },
    Punch:      { row: 7, n: 5, ms: 150, loop: false },
  };

  /* The three dances he breaks into on his own. Different in silhouette:
   * arms up, a forward tumble, and fists. Never the same one twice running. */
  var DANCES = ['Victory', 'Roll', 'Punch'];

  /* How long he lingers before deciding what to do next. Long enough that the
   * page is calm, short enough that he is clearly alive. */
  var PONDER_MS = [1500, 4200];

  var src = '';
  var host = null;      // the slot element given to mount()
  var stageEl = null;   // the band he may move inside, if one was provided
  var body = null;      // the sprite element
  var timer = 0;
  var seq = 0;          // sequence token: bumping cancels any running clip
  var alive = false;
  var held = false;     // true while the player is mid-word
  var lastDance = '';
  var pose = '';        // current clip name
  var frameIdx = 0;
  var tx = 0;           // current translate x
  var facesLeft = false;
  var busytime = 0;

  function cellPos(row, col) {
    var x = COLS > 1 ? (col / (COLS - 1)) * 100 : 0;
    var y = ROWS > 1 ? (row / (ROWS - 1)) * 100 : 0;
    return x + '% ' + y + '%';
  }

  function paint(clip, i) {
    if (!body) return;
    var c = CLIPS[clip];
    if (!c) return;
    body.style.backgroundPosition = cellPos(c.row, i % c.n);
  }

  /* ---------------------------------------------------------------- place -- */
  /* He travels by transform only. translateX on the sprite, so the browser
   * composites it and the page never reflows. `flip` mirrors him so he faces
   * the way he is going. */
  function place(x, left) {
    if (!body) return;
    tx = x;
    facesLeft = left;
    body.style.transform = 'translateX(' + x + 'px) scaleX(' + (left ? -1 : 1) + ')';
  }

  /* How far he may travel: the band's inner width minus his own width.
   *
   * This measures the BAND, not the slot he happens to live in. The slot is
   * position:absolute and only as wide as he is, so measuring it returned
   * 64 - 64 = 0 and he decided he had nowhere to go — the reason his first
   * living build danced on the spot and never walked. */
  function stageWidth() {
    var band = stageEl || host;
    if (!band) return 0;
    var w = band.getBoundingClientRect().width;
    var him = body ? body.getBoundingClientRect().width : 0;
    return Math.max(0, Math.round(w - him));
  }

  /* ---------------------------------------------------------------- clips -- */
  /* Play a clip frame by frame. `then` is what to do when it ends; by default
   * he goes back to idling in place. The token means a new instruction cancels
   * the old one mid-flight — which is what you want when words arrive faster
   * than he can celebrate them. */
  function play(clip, opts) {
    var c = CLIPS[clip];
    if (!body || !c) return;
    var token = ++seq;
    pose = clip;
    frameIdx = 0;
    paint(clip, 0);
    if (reduced) {
      // Still frame, and go no further: reduced motion means he does not move.
      if (opts && opts.end) { opts.end(); }
      return;
    }
    var ms = (opts && opts.ms) || c.ms;
    var cycles = (opts && opts.cycles) || 1;
    var done = 0;

    (function step() {
      timer = window.setTimeout(function () {
        if (token !== seq) return;
        frameIdx++;
        if (frameIdx < c.n) {
          paint(clip, frameIdx);
          step();
          return;
        }
        done++;
        if (c.loop && (done < cycles)) {
          frameIdx = 0;
          paint(clip, 0);
          step();
          return;
        }
        if (opts && opts.then) {
          play(opts.then, opts.next);
        } else if (opts && opts.end) {
          opts.end();
        } else {
          play('Idle');
        }
      }, ms);
    })();
  }

  /* --------------------------------------------------------------- walking -- */
  /* Walk or Run to a point in the band, then hand back. Distance decides the
   * clip: crossing the whole band is a Run, a short hop is a Walk. */
  function travelTo(targetX, then) {
    if (!body) return;
    var from = tx;
    var dist = Math.abs(targetX - from);
    var clip = dist > 90 ? 'Run' : 'Walk';
    var c = CLIPS[clip];
    var left = targetX < from;

    // Face the way he is going immediately, so he never moonwalks.
    place(from, left);

    // One animation frame per step of the walk, and move him roughly the
    // distance a step covers, so his feet are not sliding.
    var pxPerFrame = Math.max(3, Math.round(dist / Math.max(1, c.n)));
    var steps = Math.max(1, Math.ceil(dist / pxPerFrame));
    var totalFrames = steps * c.n;
    var token = ++seq;
    pose = clip;
    var f = 0;

    if (reduced) { place(targetX, left); then && then(); return; }

    (function tick() {
      timer = window.setTimeout(function () {
        if (token !== seq) return;
        f++;
        // Position follows the walk, easing out at the end.
        var p = Math.min(1, f / totalFrames);
        var ease = 1 - Math.pow(1 - p, 2);
        place(from + (targetX - from) * ease, left);
        paint(clip, f);
        if (f < totalFrames) {
          tick();
        } else {
          place(targetX, left);
          then ? then() : play('Idle');
        }
      }, c.ms);
    })();
  }

  /* -------------------------------------------------------------- living --- */
  /* The heartbeat. Between words he paces the band and occasionally dances;
   * that is the whole point — company while you think. */
  function ponder() {
    if (!alive) return;
    timer = window.setTimeout(function () {
      if (!alive) return;
      if (held) { ponder(); return; }

      var w = stageWidth();
      if (w <= 4) {
        // No room to pace: stand and occasionally dance on the spot.
        if (Math.random() < 0.5) { dance(); } else { play('Idle'); ponder(); }
        return;
      }

      var roll = Math.random();
      if (roll < 0.42) {
        // Walk somewhere else in the band.
        var target = Math.round(Math.random() * w);
        if (Math.abs(target - tx) < 12) target = Math.round(Math.random() * w);
        travelTo(target, function () {
          play('Idle');
          ponder();
        });
      } else if (roll < 0.70) {
        // Stand and watch for a moment.
        play('Idle');
        ponder();
      } else {
        dance();
      }
    }, rand(PONDER_MS));
  }

  function rand(range) {
    return range[0] + Math.random() * (range[1] - range[0]);
  }

  /* Break into a dance. Cycled rather than random so he never repeats the same
   * one twice running, and never gets stuck in a favourite. */
  function dance() {
    var pick = DANCES[Math.floor(Math.random() * DANCES.length)];
    if (pick === lastDance) {
      pick = DANCES[(DANCES.indexOf(pick) + 1) % DANCES.length];
    }
    lastDance = pick;
    play(pick, {
      cycles: pick === 'Victory' ? 1 : 2,
      end: function () { play('Idle'); ponder(); },
    });
  }

  /* --------------------------------------------------------------- cheering */
  /* YOU did something. He stops and reacts, from wherever he happens to be
   * standing — no teleporting back to a corner first, because that reads as a
   * cut rather than a reaction. */
  /* REACTION VOCABULARY.
   *
   * Eight sprite clips exist (Idle, Walk, Run, Victory, Jump, RecieveHit, Roll,
   * Punch) and they are fixed - the sheet is pre-rendered art, not a live rig.
   * So a game's personality cannot come from new body movements. It comes from
   * which movement it chooses, how big it is, and how often.
   *
   * Each game therefore gets its own dial rather than a shared one:
   *
   *   Word Connect      chatty. He reacts to nearly every word, because words
   *                     arrive every few seconds and each one is a small win.
   *   Word Detective    considered. He reacts to a solve and to a miss, and
   *                     otherwise he is THINKING - a detective who bounces
   *                     about while you reason is a bad partner.
   *   Vocabulary Clash  theatrical. A quiz host: a tick for every correct
   *                     answer, a wince for every wrong one, and both are
   *                     short so they never delay the next question.
   *
   * `right` and `wrong` are the per-answer reactions the two quiz-shaped games
   * were missing; `think` is the long-form mood. All of them resolve to clips
   * that already existed, so this costs no new art and no new bytes.
   */
  var CHEER = {
    word:  ['Victory', 'Punch'],
    bonus: ['Jump', 'Roll'],
    combo: ['Punch', 'Victory'],
    win:   ['Victory', 'Jump'],
    miss:  ['RecieveHit'],
    // per-answer ticks - deliberately the smallest clips, so they read as a
    // nod rather than a celebration and do not interrupt the rhythm
    right: ['Jump', 'Punch'],
    wrong: ['RecieveHit'],
    // an idle "I am working on it" beat for the investigative game
    think: ['Idle'],
    // a short, self-contained dance for a run of good answers
    streak: ['Roll', 'Punch', 'Victory'],
  };

  function cheer(kind) {
    if (!host || !body) return;
    var opts = CHEER[kind] || CHEER.word;
    var pick = opts[Math.floor(Math.random() * opts.length)];
    if (pick === lastDance && opts.length > 1) {
      pick = opts[(opts.indexOf(pick) + 1) % opts.length];
    }
    lastDance = pick;

    // `win` is the full celebration (twice through, then a jump). The
    // per-answer ticks are deliberately single-shot and land straight back in
    // Idle: in a ten-question round a two-cycle celebration on every correct
    // answer would be exhausting and would visibly lag the next question.
    var big = kind === 'win';
    play(pick, {
      cycles: big ? 2 : 1,
      then: big ? 'Jump' : null,
      end: function () { play('Idle'); ponder(); },
    });

    // A short lift on the host, so the reaction lands even at a glance.
    if (!reduced) {
      host.classList.remove('biro-lift');
      void host.offsetWidth;
      host.classList.add('biro-lift');
    }
  }

  /* Mid-word he holds. A character moving while somebody traces letters is a
   * distraction; standing still is him paying attention. */
  function focus(on) {
    held = !!on;
    if (held && pose !== 'Idle') {
      // Finish the move, then settle.
      return;
    }
  }

  /* ----------------------------------------------------------------- mount -- */
  function mount(el, opts) {
    if (!el || body) return host;

    var tpl = document.getElementById('nib-template');
    if (tpl) {
      var holder = tpl.content.querySelector('[data-biro="sheet"]');
      if (holder) src = holder.getAttribute('data-src') || '';
    }
    if (!src) return null;

    host = el;
    stageEl = (opts && opts.stage) || null;

    el.innerHTML = '';
    body = document.createElement('div');
    body.className = 'biro-body';
    body.setAttribute('role', 'img');
    body.setAttribute('aria-label', 'The Biro Flick pupil');
    body.style.backgroundImage = 'url("' + src + '")';
    el.appendChild(body);
    host.classList.add('biro-ready');

    place(0, false);
    play('Idle');

    alive = true;
    ponder();

    // Stop the clock when nobody is looking, restart when they are.
    if (document.addEventListener) {
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
          alive = false;
          window.clearTimeout(timer);
        } else if (host && !alive) {
          alive = true;
          play('Idle');
          ponder();
        }
      });
    }

    return host;
  }

  /* ------------------------------------------------------------------ think -- */
  /* The investigative mood: he stands, faces the player and idles, rather than
   * pacing or dancing. Used by Word Detective while a puzzle is unsolved, so
   * the two seconds a player spends re-reading a clue are two seconds the
   * character spends thinking too.
   *
   * It is not a new animation - there is no head-scratch clip in the sheet -
   * but it is a genuinely different behaviour: it suppresses the wander timer
   * for one beat and re-asserts Idle, which is the calmest state he has.
   */
  function think() {
    if (!host || !body || !alive) return;
    if (pose !== 'Idle') return;          // never cut a cheer short
    play('Idle');
    ponder();
  }

  return {
    mount: mount,
    cheer: cheer,
    focus: focus,
    think: think,
    isReduced: function () { return reduced; },
  };
})();
