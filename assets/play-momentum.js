/* BRYME Play — combo meter and session goal.
 *
 * WHY A SEPARATE MODULE
 * ---------------------
 * All three games now award a combo, but a combo nobody can see does nothing.
 * The meter is the same object on every page: a two-segment strip under the
 * score that fills as the chain grows and empties when it breaks. Keeping it
 * here means the three games cannot drift into three different visual
 * languages for the same idea, which is exactly what happened to the sound
 * design before it was consolidated.
 *
 * WHAT IT IS NOT ALLOWED TO DO
 * ----------------------------
 *   - It never counts down. A combo that expires while the player is reading a
 *     definition punishes reading, and reading is the point of the site.
 *   - It never makes noise on its own. Celebrating is the game's job.
 *   - It never animates when the player has asked for reduced motion.
 *
 * API
 *   BRYMEMomentum.mount(hostEl)   create/return the meter in a container
 *   BRYMEMomentum.hit(result)     grow the chain; result comes from B.momentum()
 *   BRYMEMomentum.miss()          break it
 *   BRYMEMomentum.setGoal(goal)   show the session goal
 *   BRYMEMomentum.goal(n)         advance the goal; returns true when it clears
 */
window.BRYMEMomentum = (function () {
  'use strict';

  var reduced = false;
  try {
    var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reduced = mq.matches;
    if (mq.addEventListener) {
      mq.addEventListener('change', function (e) { reduced = e.matches; });
    }
  } catch (err) {}

  var TITLES = ['', 'On a roll', 'On fire', 'Unstoppable'];

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function mount(host) {
    if (!host) return null;
    var meter = host.querySelector('.pl-combo');
    if (!meter) {
      meter = el('div', 'pl-combo');
      meter.setAttribute('aria-live', 'polite');
      meter.setAttribute('aria-atomic', 'true');
      var bar = el('div', 'pl-combo-bar');
      var fill = el('i', 'pl-combo-fill');
      bar.appendChild(fill);
      var label = el('span', 'pl-combo-label');
      var goal = el('span', 'pl-combo-goal pl-lbl');
      meter.appendChild(el('span', 'pl-combo-x pl-lbl', '\u00d71'));
      meter.appendChild(bar);
      meter.appendChild(label);
      meter.appendChild(goal);
      host.appendChild(meter);
    }
    return meter;
  }

  /* The multiplier readout updates on every hit but only CHANGES at the tiers.
   * Writing the same text every time would make a screen reader announce "1x"
   * on every single word, which is unusable with a live region. */
  function hit(res) {
    var meter = document.querySelector('.pl-combo');
    if (!meter || !res) return;
    var x = meter.querySelector('.pl-combo-x');
    var fill = meter.querySelector('.pl-combo-fill');
    var label = meter.querySelector('.pl-combo-label');

    if (x) {
      var mult = (res.mult % 1 === 0) ? res.mult : res.mult.toFixed(1);
      x.textContent = '\u00d7' + mult;
    }
    if (fill) {
      var pct = Math.min(100, (res.chain / 8) * 100);
      fill.style.width = pct + '%';
      meter.classList.toggle('hot', res.chain >= 5);
      meter.classList.toggle('blaze', res.chain >= 8);
    }
    if (label && res.tier) {
      // Only speak on a tier change, and clear it so the next tier can speak.
      label.textContent = TITLES[res.tier] || '';
      if (!reduced) {
        meter.classList.remove('bump');
        // force reflow so the animation restarts
        void meter.offsetWidth;
        meter.classList.add('bump');
      }
    }
  }

  function miss() {
    var meter = document.querySelector('.pl-combo');
    if (!meter) return;
    var x = meter.querySelector('.pl-combo-x');
    var fill = meter.querySelector('.pl-combo-fill');
    var label = meter.querySelector('.pl-combo-label');
    if (x) x.textContent = '\u00d71';
    if (fill) fill.style.width = '0%';
    if (label) label.textContent = '';
    meter.classList.remove('hot', 'blaze');
  }

  function setGoal(goal) {
    var g = document.querySelector('.pl-combo-goal');
    if (!g || !goal) return;
    var st = goal.get();
    g.textContent = st.target + '-round goal';
    setGoalProgress(st.done, st.target);
  }

  function setGoalProgress(done, target) {
    var g = document.querySelector('.pl-combo-goal');
    if (!g) return;
    var p = target ? Math.min(1, done / target) : 0;
    g.style.setProperty('--goal', Math.round(p * 100) + '%');
    g.setAttribute('data-done', done);
    g.setAttribute('data-target', target);
  }

  function goal(goalObj) {
    if (!goalObj) return false;
    var res = goalObj.add(1);
    setGoalProgress(res.done, res.target);
    return res.met;
  }

  return {
    mount: mount,
    hit: hit,
    miss: miss,
    setGoal: setGoal,
    goal: goal,
    setGoalProgress: setGoalProgress,
  };
})();
