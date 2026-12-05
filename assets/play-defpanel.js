/* BRYME Play — the word card.
 *
 * One component, used by all three games, because a word's meaning should not
 * look different depending on which game surfaced it.
 *
 * WHAT IT SHOWS
 * -------------
 *   the word            large, with its part of speech underneath
 *   pronunciation       IPA, from CMUdict
 *   the meaning         the gloss we already ship
 *   an example sentence where one exists and contains the word
 *
 * WHAT IT DELIBERATELY DOES NOT DO
 * --------------------------------
 * - It does not block play. A requirement of the brief is "no unnecessary
 *   interruptions", and in a Connect level the player may find ten words in a
 *   minute. So the card is a PANEL, not a modal: it slides in, it does not take
 *   focus, it does not trap taps, and it can be dismissed by tapping it.
 * - It does not wait to render. The gloss appears immediately from play-data;
 *   part of speech and pronunciation fade in when the detail file arrives.
 *   Rendering an empty card while a fetch resolves is how a "fast" feature
 *   feels slow.
 * - It does not speak. Pronunciation is the IPA transcription only: there is no
 *   text-to-speech voice on these devices that we can rely on, and calling
 *   speechSynthesis would read the word in whatever accent the OS happens to
 *   have, which for a Nigerian player is not the voice the dictionary describes.
 */
(function () {
  'use strict';

  var panel = null;
  var hideTimer = null;
  var D = null;          // detail cache once loaded
  var loadStarted = false;

  function ensurePanel() {
    if (panel && panel.isConnected) return panel;
    panel = document.createElement('div');
    panel.className = 'pl-defpanel';
    panel.setAttribute('role', 'status');       // announced, never focused
    panel.setAttribute('aria-live', 'polite');
    panel.addEventListener('click', function () { hide(); });
    document.body.appendChild(panel);
    return panel;
  }

  // Kick the fetch off the first time a card is shown, and never again.
  function prefetch() {
    if (loadStarted || !window.BRYME_DEFS) return;
    loadStarted = true;
    window.BRYME_DEFS.load().then(function (d) { D = d; });
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* show(word, opts)
   *   opts.def     the gloss, if the caller already has it
   *   opts.label   "Bonus", "Found", a question's word, etc
   *   opts.kind    'bonus' | 'correct' | 'wrong' to tint the card edge
   *   opts.sticky  do not auto-hide (used on a result screen)
   */
  function show(word, opts) {
    opts = opts || {};
    var data = window.BRYME_PLAY_DATA || {};
    var gloss = opts.def || (data.definitions && data.definitions[word.toLowerCase()]) || '';
    var el = ensurePanel();
    prefetch();

    function paint(detail) {
      var pos = detail && detail.pos ? detail.pos : '';
      var ipa = detail && detail.ipa ? detail.ipa : '';
      var ex = detail && detail.example ? detail.example : '';

      var html = '<div class="pl-def-head">' +
        '<b class="pl-def-word">' + esc(word) + '</b>' +
        (pos ? '<span class="pl-def-pos">' + esc(pos) + '</span>' : '') +
        (opts.label ? '<span class="pl-def-tag">' + esc(opts.label) + '</span>' : '') +
        '</div>';
      if (ipa) html += '<div class="pl-def-ipa">' + esc(ipa) + '</div>';
      if (gloss) html += '<p class="pl-def-gloss">' + esc(gloss) + '</p>';
      if (ex) html += '<p class="pl-def-ex">' + esc(ex) + '</p>';

      el.innerHTML = html;
      el.className = 'pl-defpanel show' + (opts.kind ? ' is-' + opts.kind : '');
    }

    // GA4: a definition card is the clearest signal that a player is reading
    // the vocabulary rather than only the board. Counted per open, because
    // "how often do people open these" is the question - not just whether.
    // No word is sent: a list of words a person looked up is closer to a
    // reading history than to a gameplay metric.
    if (window.BRYME && window.BRYME.track) {
      window.BRYME.track('definitions_opened', { surface: 'panel' });
    }

    // Immediate paint from what we already have, then enrich.
    paint(D ? D[word.toLowerCase()] : null);
    if (!D && window.BRYME_DEFS) {
      window.BRYME_DEFS.load().then(function (d) {
        D = d || {};
        // Only repaint if this card is still the visible one.
        if (el.classList.contains('show')) paint(D[word.toLowerCase()]);
      });
    }

    clearTimeout(hideTimer);
    if (!opts.sticky) {
      var ms = opts.ms || 3400;
      hideTimer = setTimeout(hide, ms);
    }
    return el;
  }

  function hide() {
    if (panel) panel.classList.remove('show');
    clearTimeout(hideTimer);
  }

  window.BRYMEDefPanel = { show: show, hide: hide, prefetch: prefetch };
})();
