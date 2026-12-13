/* BRYME Play — sound controls.
 *
 * A single small row: Sound on/off, Music on/off, effects volume, music volume.
 * Built here and injected into whichever page asks for it, so the four play
 * pages cannot drift apart on how the control looks or behaves.
 *
 * DESIGN DECISIONS
 * ----------------
 * - It is a row, not a modal. Four controls do not justify a dialog that must
 *   be dismissed before play, and onboarding friction is measured in lost first
 *   sessions.
 * - Both toggles are `aria-pressed` with a STABLE accessible name ("Sound",
 *   "Music") so a screen reader reports state rather than announcing
 *   "Sound off, pressed", which is contradictory.
 * - Turning sound ON while it was off plays a single quiet tap, confirming the
 *   control worked without making the player hunt for a test sound.
 * - Music is a separate toggle AND has its own volume, and is OFF by default.
 *   Research is clear that unsolicited audio is worse than silence, and it also
 *   sidesteps autoplay restrictions entirely.
 * - The two sliders are labelled by their group, not by adjacent text, because
 *   at 390px there is no room for a visible label and a usable thumb.
 */
(function () {
  'use strict';

  function build(host) {
    if (!host || !window.BRYMESound) return;
    var S = window.BRYMESound;
    var p = S.prefs();

    var row = document.createElement('div');
    row.className = 'pl-sound';
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Sound settings');

    function mkBtn(id, name, pressed, onGlyph, offGlyph, onText, offText) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pl-snd-btn';
      b.id = id;
      b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
      b.setAttribute('aria-label', name);
      b.innerHTML = '<span class="pl-snd-ico" aria-hidden="true"></span>' +
                    '<span class="pl-snd-lbl"></span>';
      b.querySelector('.pl-snd-ico').textContent = pressed ? onGlyph : offGlyph;
      b.querySelector('.pl-snd-lbl').textContent = pressed ? onText : offText;
      return b;
    }

    function setState(btn, on, onGlyph, offGlyph, onText, offText) {
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.querySelector('.pl-snd-ico').textContent = on ? onGlyph : offGlyph;
      btn.querySelector('.pl-snd-lbl').textContent = on ? onText : offText;
    }

    var soundBtn = mkBtn('pl-snd-sound', 'Sound', p.sound, '\u266A', '\u2715', 'Sound on', 'Sound off');
    var musicBtn = mkBtn('pl-snd-music', 'Music', p.music, '\u266B', '\u2715', 'Music on', 'Music off');

    soundBtn.addEventListener('click', function () {
      var on = S.setSound(soundBtn.getAttribute('aria-pressed') !== 'true');
      setState(soundBtn, on, '\u266A', '\u2715', 'Sound on', 'Sound off');
      if (on) S.play('ui');
    });

    musicBtn.addEventListener('click', function () {
      var on = S.setMusic(musicBtn.getAttribute('aria-pressed') !== 'true');
      setState(musicBtn, on, '\u266B', '\u2715', 'Music on', 'Music off');
      if (on) S.play('ui');
    });

    function mkSlider(id, label, value, onInput, onChange) {
      var el = document.createElement('input');
      el.type = 'range';
      el.className = 'pl-snd-vol';
      el.id = id;
      el.min = '0';
      el.max = '100';
      el.step = '5';
      el.value = String(Math.round(value * 100));
      el.setAttribute('aria-label', label);
      el.addEventListener('input', function () { onInput(Number(el.value) / 100); });
      el.addEventListener('change', onChange);
      return el;
    }

    var vol = mkSlider('pl-snd-vol', 'Effects volume', p.volume,
      function (v) { S.setVolume(v); },
      function () { S.play('tap'); });

    var mvol = mkSlider('pl-snd-mvol', 'Music volume', p.musicVolume,
      function (v) { S.setMusicVolume(v); },
      function () {});

    /* EACH PILL IS GROUPED WITH ITS OWN SLIDER.
     *
     * Four siblings in one flex row read as "two buttons, then two sliders",
     * and on a narrow phone they wrapped into three lines with both sliders on
     * a line of their own - so neither slider sat next to the thing it
     * controlled, and one was pushed off to the right edge. Two groups fix
     * that structurally: a slider can only ever be beside its own pill,
     * whatever the width. */
    function group(btn, slider) {
      var g = document.createElement('span');
      g.className = 'pl-snd-group';
      g.appendChild(btn);
      g.appendChild(slider);
      return g;
    }
    row.appendChild(group(soundBtn, vol));
    row.appendChild(group(musicBtn, mvol));
    host.appendChild(row);

    // Keep the controls in sync if something else changes the state (a game
    // muting itself, or another tab).
    S.onChange = function () {
      var q = S.prefs();
      setState(soundBtn, q.sound, '\u266A', '\u2715', 'Sound on', 'Sound off');
      setState(musicBtn, q.music, '\u266B', '\u2715', 'Music on', 'Music off');
      vol.value = String(Math.round(q.volume * 100));
      mvol.value = String(Math.round(q.musicVolume * 100));
    };
  }

  function init() {
    var hosts = document.querySelectorAll('[data-pl-sound]');
    for (var i = 0; i < hosts.length; i++) build(hosts[i]);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.BRYMESoundUI = { build: build, init: init };
})();
