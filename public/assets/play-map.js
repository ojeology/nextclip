/* BRYME Play — the level map.
 *
 * One shared component, mounted on each game page, showing the progression:
 * every level in order, grouped by tier, marked cleared / current / locked,
 * with the player's best score where they have one.
 *
 * WHY IT IS A SEPARATE FILE
 * All three games need the same map. Copying it into three game files would
 * guarantee they drift - one gets a mobile fix, the others do not. It reads
 * only from BRYME_PLAY_DATA and BRYME, both of which are already loaded.
 *
 * LOCKING IS NOW A REAL GATE. The brief is explicit that a player cannot skip
 * a locked level, and the previous "guidance, not a wall" policy contradicted
 * it. So a locked level is no longer a link: it renders as a <span> that is
 * visibly dimmed, is not focusable, and cannot be opened by tapping it, by
 * middle-clicking it, or by tabbing to it.
 *
 * THE PLAYER IS NEVER TRAPPED. The old policy existed for a real reason - a
 * player stuck on level 12 should not be left with an empty screen - so the
 * gate has a companion: every COMPLETED level stays fully replayable (at the
 * decaying replay XP rate, so it cannot be farmed), and the current level is
 * always one tap away. "Cannot skip" is satisfied without "cannot play".
 *
 * The ?level=N URL is also gated in each game's own script, because a gate
 * that only exists in the map is defeated by typing the URL.
 */
(function () {
  'use strict';

  var B = window.BRYME;
  var D = window.BRYME_PLAY_DATA;
  if (!B || !D) return;

  var mount = document.getElementById('pl-map');
  if (!mount) return;

  var cfg = {
    'pl-connect': { game: 'connect', levels: D.levels, url: '/play/word-connect/' },
    'pl-detective': { game: 'detective', levels: D.detectiveLevels || [], url: '/play/word-detective/' },
    'pl-clash': { game: 'clash', levels: D.clashLevels || [], url: '/play/vocabulary-clash/' },
  };

  var key = Object.keys(cfg).filter(function (k) { return document.getElementById(k); })[0];
  if (!key) return;
  var conf = cfg[key];
  if (!conf.levels.length) return;

  // The map is re-rendered whenever progress changes, so clearing a level
  // updates the grid on the same page rather than only after a reload.
  function paint() {
  var state = B.state();
  var bag = state[conf.game] || {};
  var done = Array.isArray(bag.levelsDone) ? bag.levelsDone : [];
  var order = conf.levels.map(function (l) { return l.id; });
  var currentPos = B.nextLevelPosition(conf.game, order);

  // group into tiers, preserving level order
  var tiers = [];
  conf.levels.forEach(function (lv) {
    var name = lv.tier || 'Levels';
    var last = tiers[tiers.length - 1];
    if (!last || last.name !== name) {
      tiers.push({ name: name, items: [] });
      last = tiers[tiers.length - 1];
    }
    last.items.push(lv);
  });

  var cleared = 0;

  var h = document.createElement('h2');
  h.textContent = 'All levels';
  mount.appendChild(h);

  var sub = document.createElement('p');
  sub.className = 'pl-map-sub';
  mount.appendChild(sub);

  tiers.forEach(function (tier) {
    var det = document.createElement('details');
    det.className = 'pl-tier';
    // open the tier holding the player's current level, and any tier they have
    // started; collapsed tiers are the ones ahead of them
    var holdsCurrent = tier.items.some(function (lv) { return lv.position === currentPos; });
    var holdsProgress = tier.items.some(function (lv) { return done.indexOf(lv.id) !== -1; });
    det.open = holdsCurrent || holdsProgress || tiers.length <= 2;

    var sum = document.createElement('summary');
    var name = document.createElement('span');
    name.textContent = tier.name;
    sum.appendChild(name);

    var n = tier.items.filter(function (lv) { return done.indexOf(lv.id) !== -1; }).length;
    cleared += n;
    var count = document.createElement('span');
    count.className = 'pl-tier-count';
    count.textContent = n + ' / ' + tier.items.length;
    sum.appendChild(count);
    det.appendChild(sum);

    var grid = document.createElement('div');
    grid.className = 'pl-grid';

    tier.items.forEach(function (lv) {
      var isDone = done.indexOf(lv.id) !== -1;
      var isLocked = !isDone && lv.position > currentPos;

      // A locked level is NOT an anchor. Using a <span> means there is no href
      // to copy, no link to open in a new tab, and nothing for the keyboard to
      // land on - which is what "cannot skip" has to mean if it means anything.
      var a = document.createElement(isLocked ? 'span' : 'a');
      a.className = 'pl-lv';
      if (!isLocked) a.href = conf.url + '?level=' + lv.position;
      if (isDone) a.classList.add('done');
      if (lv.position === currentPos && !isDone) a.classList.add('current');
      if (isLocked) {
        a.classList.add('locked');
        a.setAttribute('aria-disabled', 'true');
      }

      var num = document.createElement('span');
      num.textContent = isLocked ? '\u{1F512}' : lv.position;
      if (isLocked) num.setAttribute('aria-hidden', 'true');
      a.appendChild(num);

      var best = isLocked ? 0
        : ((bag.best && bag.best[lv.id]) || (bag.bestByLevel && bag.bestByLevel[lv.id]) || 0);
      if (best) {
        var sm = document.createElement('small');
        sm.textContent = 'best ' + best;
        a.appendChild(sm);
      }

      a.setAttribute('aria-label',
        'Level ' + lv.position + ', ' + tier.name +
        (isDone ? ', cleared' + (best ? ', best score ' + best : '') : '') +
        (lv.position === currentPos && !isDone ? ', next to play' : '') +
        (!isDone && lv.position > currentPos ? ', not yet reached' : ''));
      grid.appendChild(a);
    });

    det.appendChild(grid);
    mount.appendChild(det);
  });

  // This caption used to promise that unreached levels were "still playable",
  // which was true of the old soft-lock and is now a lie. A player reading it
  // would tap a locked cell and conclude the page was broken.
  sub.textContent = cleared + ' of ' + conf.levels.length + ' levels cleared. ' +
    'Clear a level to open the next. Levels you have already cleared can always be replayed.';
  }

  paint();
  B.on('change', function () {
    mount.innerHTML = '';
    paint();
  });
})();
