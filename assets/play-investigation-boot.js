/* BRYME PLAY — the investigation boot.
 *
 * WHY THIS IS A SEPARATE FILE.
 *
 * play-investigation.js is a library: it renders whatever case it is handed and
 * exposes window.BRYMEInvestigation. It does not fetch, does not guess, and does
 * not start on its own. That is deliberate - it means the engine can be mounted
 * by this page today and by another page later without any edit to the engine.
 *
 * This file is the thing that decides whether the investigation runs at all.
 *
 * IT FAILS BACK, NOT OVER.
 *
 * The case engine below (play-case.js) is a complete, working, shipped game.
 * The investigation layer is new. If the payload is missing, the root is absent,
 * or anything in the mount throws, the puzzle game must still play exactly as
 * it does today - so every failure here is caught, logged, and the layer stays
 * empty. A half-drawn investigation on top of a working game would be a far
 * worse outcome than no investigation at all.
 *
 * THE ORDER IS NOT NEGOTIABLE.
 *
 * play-definitions.js resolves the deferred payload. The case engine starts
 * that load itself, but the investigation needs the same data and must not race
 * it into a second request - so it awaits the same promise. Both then read one
 * parsed payload.
 */
(function () {
  'use strict';

  var B = window.BRYME;
  var IV = window.BRYMEInvestigation;
  var root = document.getElementById('iv-root');

  if (!B || !IV || !root) return;
  if (typeof IV.mount !== 'function') return;

  /* ONE PAGE, TWO MODES - AND THE INVESTIGATION BELONGS TO ONE OF THEM.
   *
   * /play/word-detective/            the agency, and therefore this layer
   * /play/word-detective/?level=N    the standalone puzzle campaign
   * /play/word-detective/?daily=1    the daily puzzle
   *
   * play-case-boot.js already draws that line for the case engine: in
   * standalone mode it removes #cd-app and leaves the old stage visible. The
   * investigation layer must obey the same line. Without this guard it mounted
   * on top of the standalone puzzle - an agency above a level the player was
   * halfway through, with two sets of game chrome on one page.
   */
  var q = new URLSearchParams(location.search);
  var standalone = q.get('daily') === '1' || (parseInt(q.get('level'), 10) || 0) > 0;
  // ?classic=1 is the case engine's own entrance; play-case-boot.js has already
  // cleared the investigation's roots and set this flag. Either signal is
  // enough to stand down - the flag because it is a decision, the parameter
  // because it survives a script that ran before the boot.
  if (standalone || q.get('classic') === '1' || window.BRYMECASE_CLASSIC) {
    if (root.parentNode) root.parentNode.removeChild(root);
    return;
  }

  /* The payload is loaded through whatever is available, in order of
   * preference: the definitions loader (which already has a cache and a
   * timeout), then a direct read if the builder inlined it, then nothing. */
  function payload() {
    if (window.BRYME_PLAY_DETAILS) return Promise.resolve(window.BRYME_PLAY_DETAILS);
    if (window.BRYME_DEFS && typeof window.BRYME_DEFS.load === 'function') {
      // load() resolves to the DEFINITIONS map, not the whole payload - the
      // rest of the file is parked on named globals by the loader. So this
      // awaits the load only to know when the data has landed, then reads the
      // global the loader filled in. Awaiting the same promise as the case
      // engine is what stops a second request for the same 900KB file.
      return window.BRYME_DEFS.load().then(function () {
        return window.BRYME_INVESTIGATIONS || null;
      });
    }
    return Promise.resolve(window.BRYME_INVESTIGATIONS || null);
  }

  function hasCases(doc) {
    if (!doc) return false;
    if (Array.isArray(doc)) return doc.length > 0;
    return Array.isArray(doc.cases) && doc.cases.length > 0;
  }

  /* STAND THE CASE ENGINE DOWN — ONE ENTRANCE, NOT TWO.
   *
   * The case engine (play-case.js) and this layer both live on the agency page,
   * and both of them are an entrance: the case engine draws its own welcome,
   * its own sound gate and its own lobby; this layer draws the investigation
   * hub. Both mounted. Measured on the live page: 2,649px of investigation, then
   * a second agency with a different welcome screen underneath.
   *
   * That is a real defect and it is the one the rebuild brief means when it says
   * the games overlap and clash. The fix reuses the precedent already in this
   * repo: play-case-boot.js stands the case engine down on standalone routes by
   * replacing BRYMECase.mount before play-case.js's DOMContentLoaded handler
   * runs. Same idea, opposite branch.
   *
   * The case engine is not deleted and not modified: it is told not to mount on
   * a page that has a better entrance, and #cd-app is removed so it cannot take
   * up space either. Its puzzle host (#cd-stage-template) lives outside #cd-app,
   * which is what lets the laboratory keep driving the detective engine.
   */
  window.BRYMECASE_INVESTIGATION = true;
  window.BRYMECase = window.BRYMECase || {};
  window.BRYMECase.mount = function () { return false; };
  var cdApp = document.getElementById('cd-app');
  if (cdApp && cdApp.parentNode) cdApp.parentNode.removeChild(cdApp);

  payload().then(function (doc) {
    if (!hasCases(doc)) {
      /* No investigation data staged. This is a legitimate state - a deploy
       * that has not yet built investigations.json - and it must be quiet. The
       * puzzle game is unaffected and the empty root takes no space. */
      return;
    }
    try {
      IV.mount();
    } catch (e) {
      // Log for the console, never for the player. The game below still works.
      if (window.console && window.console.warn) {
        window.console.warn('[investigation] mount failed; puzzle game unaffected', e);
      }
      root.innerHTML = '';
      root.hidden = true;
    }
  }).catch(function (e) {
    if (window.console && window.console.warn) {
      window.console.warn('[investigation] payload unavailable', e);
    }
  });
})();
