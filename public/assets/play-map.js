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
 * LOCKING IS A GUIDANCE DEVICE, NOT A WALL. The "current" level is the first
 * one not yet cleared, and later levels are marked locked because a player who
 * jumps to level 80 has a worse time. But every level stays a working link:
 * getting stuck should not trap someone, and replaying an old level is always
 * allowed. The brief says "no premature unlocks", so the visual state is strict
 * even though the link is not.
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
      var a = document.createElement('a');
      a.className = 'pl-lv';
      a.href = conf.url + '?level=' + lv.position;
      var isDone = done.indexOf(lv.id) !== -1;
      if (isDone) a.classList.add('done');
      if (lv.position === currentPos && !isDone) a.classList.add('current');
      else if (!isDone && lv.position > currentPos) a.classList.add('locked');

      var num = document.createElement('span');
      num.textContent = lv.position;
      a.appendChild(num);

      var best = (bag.best && bag.best[lv.id]) || (bag.bestByLevel && bag.bestByLevel[lv.id]) || 0;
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

  sub.textContent = cleared + ' of ' + conf.levels.length + ' levels cleared. ' +
    'Levels you have not reached are marked but still playable.';
  }

  paint();
  B.on('change', function () {
    mount.innerHTML = '';
    paint();
  });
})();
