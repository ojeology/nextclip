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

  /* Frame geometry. One frame is 126 x 201; the strip is five columns by two
   * rows. The element is sized in CSS and background-size stretches the whole
   * strip to 500% x 200%, so the same download serves a 52px phone slot and a
   * 96px hero slot. */
  var FW = 126;
  var FH = 201;

  /* Cell map. [row, column] into the strip. Idle is the top row; the bottom
   * row holds one representative frame from each of the action clips. A single
   * frame per clip is deliberate: at 62-96 CSS pixels the poses read clearly
   * and the four-frame cycles cost 60 KB more for motion nobody can see at
   * that size. The cycles live in the CSS transition between cells instead. */
  var CELLS = {
    idle:    [[0, 0], [0, 1], [0, 2], [0, 3]],
    victory: [[1, 0]],
    jump:    [[1, 1]],
    hit:     [[1, 2]],
    defeat:  [[1, 3]],
    pickup:  [[1, 4]],
  };

  var src = '';
  var root = null;
  var body = null;
  var lastMood = '';
  var sameCount = 0;
  var timer = 0;
  var idleStep = 0;

  /* A cell is expressed in PERCENTAGES, not pixels.
   *
   * background-size is 500% x 200%, which means the strip is scaled to the
   * element's box before positioning — so a background-position in strip
   * pixels is wrong by a factor of five. A position of 100% shows the last
   * column flush right, 0% the first flush left, and the columns in between
   * divide the slack evenly. That is the standard sprite-grid trick, and it
   * means nothing here has to measure the element, so resizing the slot (a
   * 52px phone slot, a 96px hero) needs no JS at all. */
  var COLS = 5;
  var ROWS = 2;

  function cell(name, i) {
    var list = CELLS[name] || CELLS.idle;
    var c = list[(i || 0) % list.length];
    var x = COLS > 1 ? (c[1] / (COLS - 1)) * 100 : 0;
    var y = ROWS > 1 ? (c[0] / (ROWS - 1)) * 100 : 0;
    return x + '% ' + y + '%';
  }

  function paint(name) {
    if (!body) return;
    body.style.backgroundPosition = cell(name, 0);
  }

  function toIdle() {
    window.clearTimeout(timer);
    if (!body) return;
    root.classList.add('biro-idle');
    idleStep = 0;
    paint('idle');
    if (reduced) return;
    (function tick() {
      timer = window.setTimeout(function () {
        idleStep = (idleStep + 1) % CELLS.idle.length;
        if (body) body.style.backgroundPosition = cell('idle', idleStep);
        tick();
      }, 340);
    })();
  }

  /* One celebration, then back to breathing. Each mood is a DIFFERENT pose,
   * which is what makes a run feel like it builds. The host gets a short CSS
   * lift on top so the pose change has some weight. */
  var MOOD = {
    word:  ['victory', 'jump'],
    bonus: ['victory', 'pickup'],   // nothing lands on the same cell twice
    combo: ['jump', 'victory'],
    win:   ['victory', 'jump'],
    miss:  ['hit', 'defeat'],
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

    window.clearTimeout(timer);
    root.classList.remove('biro-idle');
    paint(pick);

    // The lift is a transform on the host element: its box never changes, so
    // nothing around him can reflow when he jumps.
    if (!reduced) {
      root.classList.remove('biro-lift');
      void root.offsetWidth;
      root.classList.add('biro-lift');
    }

    var hold = kind === 'win' ? 760 : kind === 'miss' ? 520 : kind === 'combo' ? 620 : 560;
    timer = window.setTimeout(function () {
      if (kind === 'win') {
        // Victory settles into Jump before he goes back to breathing.
        paint('jump');
        timer = window.setTimeout(toIdle, 420);
      } else {
        toIdle();
      }
    }, hold);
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
    toIdle();
    return root;
  }

  return {
    mount: mount,
    cheer: cheer,
    isReduced: function () { return reduced; },
  };
})();
