/* BRYME Word Detective — mode boot.
 *
 * ONE PAGE, TWO THINGS THAT CAN BE TRUE.
 *
 *   /play/word-detective/              -> the agency (the transformation)
 *   /play/word-detective/?level=N      -> the standalone campaign puzzle
 *   /play/word-detective/?daily=1      -> the daily puzzle
 *   /play/word-detective/?case=case-2  -> the agency, with that case open
 *
 * The agency is the front door because the brief makes it the front door. But
 * every existing URL still has to work exactly as it did, because they are in
 * bookmarks, in the hub's level map, in the standalone "Puzzles" link and in
 * other people's shared messages.
 *
 * So this file is the switch. It runs BEFORE the two engines decide what to do
 * with themselves, and it either shows the agency or leaves the legacy stage
 * visible. Nothing else has to know which mode it is in.
 */
(function () {
  'use strict';

  var params = new URLSearchParams(location.search);
  var standalone = params.get('daily') === '1' ||
                   (parseInt(params.get('level'), 10) || 0) > 0;

  /* A FOURTH MODE, AND WHY IT EXISTS.
   *
   *   (nothing)        the investigation: one entrance, the agency hub
   *   ?level= / ?daily  a standalone puzzle
   *   ?classic=1       the case engine, on its own
   *
   * The case engine is a complete, working product of its own: five word
   * puzzles, an evidence board, an archive, a two-minute cooldown and a
   * wrong-verdict screen. It was the agency's front door until the
   * investigation layer took that job, and there is no version of "one
   * entrance" that requires deleting a working game - so it gets its own door
   * instead of a second door on the same wall.
   *
   * Without this, the only way to play it was to scroll past 2,649px of
   * investigation, and scripts/play-tests/deduction.py - thirty-two checks over
   * the board, the suspect strip and the evidence sheet - had nothing to drive.
   */
  var classic = params.get('classic') === '1';

  var app = document.getElementById('cd-app');
  var tpl = document.getElementById('cd-stage-template');
  var room = document.querySelector('.cd-room');
  var stage = tpl ? tpl.content.querySelector('section') : null;

  /* ?classic=1 - THE CASE ENGINE'S OWN ENTRANCE.
   *
   * This branch runs BEFORE play-case.js's mount handler and before the
   * investigation boot, and its whole job is to make the page look exactly as
   * it did before the investigation layer existed: no hub, no notebook, one
   * agency.
   */
  if (classic) {
    window.BRYMECASE_CLASSIC = true;
    var ivRoot = document.getElementById('iv-root');
    if (ivRoot && ivRoot.parentNode) ivRoot.parentNode.removeChild(ivRoot);
    var ivToast = document.getElementById('iv-toast');
    if (ivToast && ivToast.parentNode) ivToast.parentNode.removeChild(ivToast);
    window.BRYMECASE_STANDALONE = false;
    // The investigation boot reads this before it decides to take over.
    window.BRYMECASE_INVESTIGATION = false;
    if (stage) stage.hidden = true;
    return;
  }

  if (standalone) {
    /* STANDALONE.
     *
     * The old page, with the old behaviour. The case engine must not mount -
     * it would draw an agency over the puzzle - so it is told to stand down
     * before play-case.js's DOMContentLoaded handler runs.
     */
    window.BRYMECase = window.BRYMECase || {};
    window.BRYMECase.mount = function () { return false; };
    window.BRYMECASE_STANDALONE = true;

    if (app && app.parentNode) app.parentNode.removeChild(app);
    if (room && room.parentNode) room.parentNode.removeChild(room);
    document.body.classList.remove('cd-body');

    // Standalone gets the template's content as a live, visible stage.
    if (tpl) {
      var live = document.importNode(tpl.content, true);
      var sec = live.querySelector('section');
      if (sec) sec.hidden = false;
      var frame = document.querySelector('.pl-wrap');
      if (frame) frame.insertBefore(live, frame.firstChild);

      /* AND THE LEVEL MAP.
       *
       * The agency page has no level map - the agency has cases instead - but
       * every standalone route still ends with the 250-level grid, and
       * play-map.js mounts into #pl-map by id. Dropping it silently removed
       * navigation from all 250 levels. It is created here, only in this
       * branch, so the agency never pays for it.
       */
      var map = document.createElement('div');
      map.className = 'pl-map';
      map.id = 'pl-map';
      if (frame) frame.appendChild(map);

      /* play-map.js has no init function and no load event - it resolves
       * #pl-map at the top of its IIFE and returns if it is missing. So it has
       * to run AFTER this node exists, which means loading it here rather than
       * letting the page's <script> tag fire it too early. That is why the
       * build stops listing it as a page script and it is injected at exactly
       * this point instead. */
      var ms = document.createElement('script');
      ms.src = '/assets/play-map.js';
      document.body.appendChild(ms);
    }

    /* The agency page no longer preloads the puzzle engine (a case stage
     * injects its own copy, so exactly one runs). Standalone mode therefore
     * loads it here, once, the way the page always did. */
    var s = document.createElement('script');
    s.src = '/assets/play-detective.js';
    document.body.appendChild(s);

    // Belt and braces: kill any agency furniture that slipped through.
    var rot = document.getElementById('cd-rotate');
    if (rot && rot.parentNode) rot.parentNode.removeChild(rot);
    return;
  }

  /* AGENCY. The puzzle engine still loads - it is what a case stage runs - but
   * its own markup stays hidden until a case mounts it, and it must not pick a
   * level of its own before then. */
  window.BRYMECASE_STANDALONE = false;
  // In agency mode nothing is mounted until a case stage asks for it.
  if (stage) stage.hidden = true;
})();
