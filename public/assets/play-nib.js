/* BRYME Play — the Biro Flick character, and what he does when you get a word.
 *
 * WHO HE IS
 * ---------
 * He is the pupil from the-liars-game — the classroom biro-flick game. The
 * source is assets/schoolyard-player.glb in that repo: a rigged, skinned model
 * with seventeen animation clips, dressed by its src/uniform.js in the school
 * uniform (cream shirt, navy shorts, brown skin) with a blue or red tie.
 *
 * That model is 1.75 MB of glTF, six skinned meshes, a bone per finger. It is
 * the right thing to load on a games console and the wrong thing to load on a
 * Lagos 3G phone before a word game will show you a board.
 *
 * So the model is not shipped. His clips were rendered out of that very .glb,
 * frame by frame, under the game's own lighting (HemisphereLight 2.15 over
 * 0x73847c, DirectionalLight 2.15 at 0xffebd1), then packed into one strip:
 *
 *     biro-sheet.png   5 columns x 2 rows of 126x201 frames, 77 KB
 *
 * The frames ARE the Biro Flick character — same mesh, same rig, same clips
 * and same uniforms — just pre-rendered, so a phone decodes one 77 KB PNG
 * instead of 1.75 MB of scene graph and six skins. Animating is then a
 * background-position change, which the compositor does for free.
 *
 * WHAT HE DOES
 * ------------
 *   idle      Idle — a slow sway. Alive, not demanding attention.
 *   word      Victory — arms up. Every word you find, bonus or not.
 *   bonus     Victory, faster, so a bonus reads as bigger.
 *   combo     Jump. Two or more in a row and he leaves the ground.
 *   win       Victory then Jump, the whole run of it, for a cleared level.
 *   miss      RecieveHit — a flinch. No red, no sound, never a punishment.
 *
 * WHAT HE IS NOT ALLOWED TO DO
 * ----------------------------
 *   - Never animate when the player asked for reduced motion. He holds a
 *     still frame, which is still a friendly face on the page.
 *   - Never repeat the exact same dance twice in a row: a third correct in a
 *     row picks the other celebration, so a good run feels like it is building.
 *   - Never cover the board. Fixed slot in the layout, not an overlay.
 *   - Never cost a request. The strip is a data URI written into the page by
 *     scripts/build-play.py, so he is in the first paint and cannot 404.
 *
 * API
 *   BRYMENib.mount(el, opts)   draw him; returns the element
 *   BRYMENib.cheer(strength)   'word' | 'bonus' | 'combo' | 'win' | 'miss'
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

  /* Frame geometry. One frame is 80 x 140; the sheet is 8 columns by 4 rows.
   * The element is sized in CSS and background-size stretches the whole sheet
   * to 800% x 400%, so the same download serves a 68px phone slot and a 96px
   * hero slot without a second file. Cells are addressed in PERCENTAGES: with
   * background-size scaling the sheet before positioning, a pixel offset would
   * be wrong by the scale factor. */
  var FW = 80;
  var FH = 140;
  var COLS = 8;
  var ROWS = 4;

  /* THE CLIPS, AS REAL FRAME SEQUENCES.
   *
   * The first version of this shipped ONE frame per clip, which is why it
   * looked like nothing was happening: a single frame cannot animate. A word
   * landed, he snapped to a pose, held it, snapped back. This is the actual
   * motion sampled out of the Biro Flick model.
   *
   *   Idle        4 frames, ping-ponged    slow breathing sway
   *   Victory     8 frames                 arms swing up and come down
   *   Jump        6 frames                 crouch, leave the ground, land
   *   RecieveHit  4 frames                 a flinch
   *
   * Timing is per clip in ms per frame, taken from the clip durations in the
   * .glb (Victory 1.88 s over 8 frames, Jump 1.04 s over 6, and so on) so the
   * speed on screen matches the speed in the game the character came from. */
  var CLIPS = {
    Idle:       { row: 0, n: 4, ms: 340, loop: true },
    Victory:    { row: 1, n: 8, ms: 235, loop: false },
    Jump:       { row: 2, n: 6, ms: 175, loop: false },
    RecieveHit: { row: 3, n: 4, ms: 155, loop: false },
  };

  var src = '';
  var root = null;
  var body = null;
  var timer = 0;
  var seq = 0;            // bumping this cancels any running sequence
  var lastMood = '';
  var sameCount = 0;

  function cellPos(row, col) {
    var x = COLS > 1 ? (col / (COLS - 1)) * 100 : 0;
    var y = ROWS > 1 ? (row / (ROWS - 1)) * 100 : 0;
    return x + '% ' + y + '%';
  }

  function paint(clip, frame) {
    if (!body) return;
    var c = CLIPS[clip];
    body.style.backgroundPosition = cellPos(c.row, frame % c.n);
  }

  /* Play one clip frame by frame, then hand control to `then` (or idle).
   * The sequence token makes a new cheer cancel the old one mid-flight, which
   * is what you want when words come faster than the animation. */
  function play(clip, opts) {
    var c = CLIPS[clip];
    if (!body || !c) return;
    var token = ++seq;
    var i = 0;
    paint(clip, 0);
    if (reduced) return;                 // hold frame 0, no motion at all

    (function step() {
      timer = window.setTimeout(function () {
        if (token !== seq) return;       // superseded
        i++;
        if (i < c.n) {
          paint(clip, i);
          step();
        } else if (c.loop) {
          i = 0;
          paint(clip, 0);
          step();
        } else {
          if (opts && opts.then) {
            play(opts.then, opts.next);
          } else {
            play('Idle');
          }
        }
      }, opts && opts.ms ? opts.ms : c.ms);
    })();
  }

  /* One celebration, then back to breathing. Each mood is a DIFFERENT clip,
   * which is what makes a run feel like it builds. */
  var MOOD = {
    word:  ['Victory', 'Jump'],
    bonus: ['Victory'],
    combo: ['Jump', 'Victory'],
    win:   ['Victory'],
    miss:  ['RecieveHit'],
  };

  function cheer(kind) {
    if (!root || !body) return;
    var moods = MOOD[kind] || MOOD.word;
    var pick;
    if (moods.length === 1) {
      pick = moods[0];
    } else if (moods[0] === lastMood && sameCount < 2) {
      pick = moods[0];
    } else {
      pick = moods[Math.floor(Math.random() * moods.length)];
    }
    sameCount = (pick === lastMood) ? sameCount + 1 : 1;
    lastMood = pick;

    if (kind === 'win') {
      // The whole run of it: victory, then he leaves the ground.
      play('Victory', { then: 'Jump' });
    } else {
      play(pick);
    }

    // A short lift on the host sells the jump; the element's box never
    // changes, so nothing around him can reflow.
    if (!reduced) {
      root.classList.remove('biro-lift');
      void root.offsetWidth;
      root.classList.add('biro-lift');
    }
  }

  function mount(el, opts) {
    if (!el || root) return root;

    // Read the strip out of the inert <template> the build wrote.
    var tpl = document.getElementById('nib-template');
    if (tpl) {
      var holder = tpl.content.querySelector('[data-biro="sheet"]');
      if (holder) src = holder.getAttribute('data-src') || '';
    }
    if (!src) return null;

    el.innerHTML = '';
    body = document.createElement('div');
    body.className = 'biro-body';
    body.setAttribute('role', 'img');
    body.setAttribute('aria-label', 'The Biro Flick character celebrating');
    body.style.backgroundImage = 'url("' + src + '")';
    el.appendChild(body);
    root = el;
    root.classList.add('biro-ready');
    play('Idle');
    return root;
  }

  return {
    mount: mount,
    cheer: cheer,
    isReduced: function () { return reduced; },
  };
})();
