/* BRYME Play — sound controls.
 *
 * A single small row: Sound on/off, Music on/off, volume. It is built here and
 * injected into whichever page asks for it, so the three games and the landing
 * page cannot drift apart on how the control looks or behaves.
 *
 * DESIGN DECISIONS
 * ----------------
 * - It is a row, not a modal. Three controls do not justify a dialog that must
 *   be dismissed before play, and onboarding friction is measured in lost
 *   first sessions.
 * - Both toggles are `aria-pressed`, so assistive technology reports state
 *   rather than label text.
 * - Turning sound ON while it was off plays a single quiet tap. That confirms
 *   the control worked without making the player hunt for a test sound.
 * - Music is a separate toggle and is OFF by default. Research is clear that
 *   unsolicited audio is worse than silence, and it also dodges autoplay
 *   restrictions entirely.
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

    function mkBtn(id, labelOn, labelOff, pressed) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pl-snd-btn';
      b.id = id;
      b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
      b.setAttribute('aria-label', id === 'pl-snd-sound' ? 'Sound' : 'Music');
      b.innerHTML = '<span class="pl-snd-ico" aria-hidden="true"></span>' +
                    '<span class="pl-snd-lbl"></span>';
      b.querySelector('.pl-snd-lbl').textContent = pressed ? labelOn : labelOff;
      b.querySelector('.pl-snd-ico').textContent = pressed ? '\u266A' : '\u2715';
      return b;
    }

    var soundBtn = mkBtn('pl-snd-sound', 'Sound on', 'Sound off', p.sound);
    var musicBtn = mkBtn('pl-snd-music', 'Music on', 'Music off', p.music);

    soundBtn.addEventListener('click', function () {
      var on = S.setSound(soundBtn.getAttribute('aria-pressed') !== 'true');
      soundBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      soundBtn.querySelector('.pl-snd-lbl').textContent = on ? 'Sound on' : 'Sound off';
      soundBtn.querySelector('.pl-snd-ico').textContent = on ? '\u266A' : '\u2715';
      if (window.BRYMEFeel) window.BRYMEFeel.setEnabled(true);
    });

    musicBtn.addEventListener('click', function () {
      var on = S.setMusic(musicBtn.getAttribute('aria-pressed') !== 'true');
      musicBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      musicBtn.querySelector('.pl-snd-lbl').textContent = on ? 'Music on' : 'Music off';
      musicBtn.querySelector('.pl-snd-ico').textContent = on ? '\u266B' : '\u2715';
    });

    var vol = document.createElement('input');
    vol.type = 'range';
    vol.className = 'pl-snd-vol';
    vol.id = 'pl-snd-vol';
    vol.min = '0';
    vol.max = '100';
    vol.step = '5';
    vol.value = String(Math.round(p.volume * 100));
    vol.setAttribute('aria-label', 'Volume');
    vol.addEventListener('input', function () {
      S.setVolume(Number(vol.value) / 100);
    });
    vol.addEventListener('change', function () {
      S.play('tap');  // hear the level you just set
    });

    row.appendChild(soundBtn);
    row.appendChild(musicBtn);
    row.appendChild(vol);
    host.appendChild(row);
  }

  // Any element with data-pl-sound gets the row appended to it.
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
