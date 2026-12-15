/* BRYME original-puzzle selection, staged for the rewritten Blackwood episode.
 * No game imports this module yet. A caller supplies approved content and must
 * record each question when displayed, not when a paper is merely prepared.
 * This module never fabricates questions or clears case progress.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEPuzzleSelector = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var HISTORY_KEY = 'bryme-blackwood-brain-teaser-history-v1';
  var HISTORY_LIMIT = 1000;
  function valid(item) {
    return item && item.status === 'approved' && typeof item.id === 'string' && item.id &&
      typeof item.concept_id === 'string' && item.concept_id &&
      typeof item.category === 'string' && item.category &&
      Number.isInteger(item.difficulty) && item.difficulty >= 1 && item.difficulty <= 5 &&
      typeof item.prompt === 'string' && item.prompt.trim() &&
      Array.isArray(item.options) && item.options.length === 4 &&
      item.options.every(function (x) { return typeof x === 'string' && x.trim(); }) &&
      Number.isInteger(item.correct) && item.correct >= 0 && item.correct < 4 &&
      typeof item.explanation === 'string' && item.explanation.trim();
  }
  function readHistory(store) {
    try {
      var raw = store && store.getItem(HISTORY_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter(function (r) {
        return r && typeof r.id === 'string' && typeof r.concept_id === 'string';
      }).slice(-HISTORY_LIMIT) : [];
    } catch (e) { return []; }
  }
  function recordShown(store, question) {
    if (!valid(question)) return false;
    try {
      if (!store) return false;
      var history = readHistory(store);
      history.push({ id: question.id, concept_id: question.concept_id });
      store.setItem(HISTORY_KEY, JSON.stringify(history.slice(-HISTORY_LIMIT)));
      return true;
    } catch (e) { return false; }
  }
  /* Quotas describe targets, not a licence to repeat a question unnecessarily.
   * Freshness is ranked before balancing. If all content has been seen, select
   * oldest-seen concepts/IDs first. A concept cannot appear twice in a paper.
   * With insufficient distinct approved content, return an explicit shortage;
   * the caller must stop safely, not quietly lower a 10-question pass threshold.
   */
  function draw(bank, options) {
    options = options || {};
    var n = Number.isInteger(options.count) && options.count > 0 ? options.count : 10;
    var hist = Array.isArray(options.history) ? options.history : [];
    var rand = typeof options.random === 'function' ? options.random : Math.random;
    var categories = options.categoryTargets || {};
    var difficulties = options.difficultyTargets || {};
    var cooldown = Number.isInteger(options.cooldown) && options.cooldown >= 0 ? options.cooldown : 200;
    var lastId = Object.create(null), lastConcept = Object.create(null);
    hist.forEach(function (h, i) {
      if (h && typeof h.id === 'string') lastId[h.id] = i;
      if (h && typeof h.concept_id === 'string') lastConcept[h.concept_id] = i;
    });
    var usedIds = Object.create(null), usedConcepts = Object.create(null), cats = Object.create(null), levels = Object.create(null), selected = [];
    var pool = (Array.isArray(bank) ? bank : []).filter(valid).map(function (q) { return { q:q, tie:rand() }; });
    while (selected.length < n) {
      var available = pool.filter(function (x) { return !usedIds[x.q.id] && !usedConcepts[x.q.concept_id]; });
      if (!available.length) break;
      available.sort(function (a,b) {
        function order(entry) {
          var q = entry.q, ci = lastConcept[q.concept_id], ii = lastId[q.id];
          var recentConcept = ci !== undefined && hist.length - ci <= cooldown;
          var recentId = ii !== undefined && hist.length - ii <= cooldown;
          var tier = (recentConcept || recentId) ? 2 : (ci !== undefined || ii !== undefined) ? 1 : 0;
          var last = Math.max(ci === undefined ? -1 : ci, ii === undefined ? -1 : ii);
          var deficit = Math.max(0,(categories[q.category] || 0) - (cats[q.category] || 0)) +
                        Math.max(0,(difficulties[q.difficulty] || 0) - (levels[q.difficulty] || 0));
          // Fresh unseen and outside-cooldown content: fill quotas first. When
          // forced to repeat recently-seen ideas, least-recent wins first.
          return { tier:tier, last:last, deficit:deficit, tie:entry.tie };
        }
        var x=order(a), y=order(b);
        if (x.tier !== y.tier) return x.tier-y.tier;
        if (x.tier > 0 && x.last !== y.last) return x.last-y.last;
        if (x.deficit !== y.deficit) return y.deficit-x.deficit;
        if (x.last !== y.last) return x.last-y.last;
        return x.tie-y.tie;
      });
      var chosen=available[0].q;
      selected.push(chosen);usedIds[chosen.id]=true;usedConcepts[chosen.concept_id]=true;
      cats[chosen.category]=(cats[chosen.category]||0)+1;
      levels[chosen.difficulty]=(levels[chosen.difficulty]||0)+1;
    }
    return { questions:selected, requested:n, shortage:Math.max(0,n-selected.length),
      usedCooldownFallback:selected.some(function(q){var last=lastConcept[q.concept_id];return last !== undefined && hist.length-last <= cooldown;}),
      categoryCounts:cats, difficultyCounts:levels };
  }
  return { HISTORY_KEY:HISTORY_KEY, readHistory:readHistory, recordShown:recordShown, draw:draw };
});
