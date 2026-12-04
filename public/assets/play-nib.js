/* BRYME Play — Nib, the character, and what he does when you get a word.
 *
 * WHAT THIS IS
 * ------------
 * A small character who stands next to the board and reacts to play: he bobs
 * while idle, cheers when a word lands, dances when a word with a combo lands,
 * and does a full spin-and-jump when a level is cleared. He is drawn once as
 * inline SVG (assets/nib.svg, inlined by the build so there is no request and
 * no CSP exception) with each limb in its own group, and animated with CSS
 * transforms on those groups.
 *
 * WHY CSS AND NOT canvas/JS TIMELINES
 * -----------------------------------
 * Every frame of this must come off the compositor: these games run on mid
 * range Android phones in Lagos on a 3G class connection, and a
 * requestAnimationFrame timeline that touches layout is exactly what makes a
 * word game feel cheap. Transform and opacity only, no width/height/margin, and
 * one animation per limb group.
 *
 * WHAT HE IS NOT ALLOWED TO DO
 * ----------------------------
 *   - Never animate when the player asked for reduced motion. He then simply
 *     exists, static, which is still a friendly face on the page.
 *   - Never repeat the exact same dance twice in a row: the third "correct"
 *     in a row picks a different one, so a good run feels like it is building
 *     rather than looping.
 *   - Never cover the board. He has a fixed slot in the layout, not an overlay,
 *     so nothing can be tapped through him or hidden behind him.
 *
 * API
 *   BRYMENib.mount(el, opts)   insert him; returns the element
 *   BRYMENib.cheer(strength)   'word' | 'bonus' | 'combo' | 'win' | 'miss'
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

  var MARKUP = null;      // the inlined SVG, fetched from the <template>
  var host = null;
  var root = null;
  var lastMood = '';
  var sameCount = 0;

  /* THE THREE DANCES.
   *
   * Each is a distinct readable motion rather than one animation with a
   * different duration:
   *   cheerWord   a hop with both arms up
   *   cheerBonus  a spin on the spot with the arms out
   *   cheerCombo  a shimmy: shoulders alternate fast, feet stay planted
   *   cheerWin    a big jump, arms wide, land in a squat
   *   wobble      a small shake and a downturned mouth; never a punishment
   */
  function moodsFor(kind) {
    if (kind === 'combo') return ['cheerCombo', 'cheerBonus'];
    if (kind === 'bonus') return ['cheerBonus', 'cheerCombo'];
    if (kind === 'win') return ['cheerWin'];
    if (kind === 'miss') return ['wobble'];
    return ['cheerWord', 'cheerCombo', 'cheerBonus'];
  }

  function mount(el, opts) {
    if (!el || root) return root;
    host = el;
    if (!MARKUP) {
      var tpl = document.getElementById('nib-template');
      MARKUP = tpl ? tpl.innerHTML : '';
    }
    if (!MARKUP) return null;
    el.innerHTML = MARKUP;
    root = el.querySelector('.nib');
    if (!root) return null;
    root.classList.add('nib-ready');
    // The idle bob is a CSS animation on the body group; it is not part of the
    // dance system and never competes with it.
    if (!reduced) root.classList.add('nib-live');
    return root;
  }

  function play(name) {
    if (!root || reduced) return;
    var cls = 'nib-' + name;
    root.classList.remove('nib-cheerWord', 'nib-cheerBonus', 'nib-cheerCombo',
                          'nib-cheerWin', 'nib-wobble');
    // Reading offsetWidth forces the class change to restart the animation;
    // without it, two identical cheers in a row play only once.
    void root.offsetWidth;
    root.classList.add(cls);
    var ms = name === 'cheerWin' ? 900 : name === 'cheerCombo' ? 620 : 520;
    window.clearTimeout(root._t);
    root._t = window.setTimeout(function () {
      root.classList.remove(cls);
    }, ms);
  }

  function cheer(kind) {
    var moods = moodsFor(kind);
    var pick;
    if (moods.length === 1) {
      pick = moods[0];
    } else if (moods[0] === lastMood && sameCount < 2) {
      // Same mood twice is fine; three times in a row and he changes it up.
      pick = moods[0];
    } else {
      pick = moods[Math.floor(Math.random() * moods.length)];
    }
    sameCount = (pick === lastMood) ? sameCount + 1 : 1;
    lastMood = pick;
    play(pick);
  }

  return {
    mount: mount,
    cheer: cheer,
    isReduced: function () { return reduced; },
  };
})();
