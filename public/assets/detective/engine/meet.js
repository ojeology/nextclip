/* Meeting the household.
 *
 * WHY THIS SCREEN EXISTS
 *
 * There wasn't one. The landing showed five names and five one-line hooks, and
 * then the suspect board threw the same five cards at you again with a lock on
 * them. Between "here is a case" and "choose who to question" there was nothing
 * - no scene in which you met anybody, heard anybody, or formed an opinion
 * about who was lying before the game asked you to prove it.
 *
 * A detective story that skips the introductions has no suspects, only buttons.
 * So this is the scene the episode was missing: five people, one at a time, in
 * their own room, lit as they will be lit for the rest of the case, each saying
 * one line in their own voice about the night Otto Blackwood went out.
 *
 * IT IS A SCENE, NOT A LIST
 *
 * One person fills the screen. Their portrait is the ground; their name is set
 * in the largest type in the game; what they say is typeset as dialogue and -
 * where the browser has a voice - spoken aloud in a register that belongs to
 * them. You advance when you are ready. Nobody is rushable through their own
 * introduction.
 *
 * WHAT IT MUST NOT DO
 *
 * It never tells you who is lying, and it never hints. The line each person
 * says is the line they will still be saying when you question them: it is
 * evidence, stated before you know it is evidence. A player who comes back to
 * this screen after the solution should find it was all there.
 *
 * It also cannot be skipped past into the case. Finishing it opens the first
 * interview; leaving is not offered until every person has been met, because
 * arriving at the suspect board without having met anyone is the exact
 * experience this screen was built to end.
 */
(function (root) {
  'use strict';

  var State = root.BRYMEDetectiveState;
  var VO = root.BRYMEVoiceover;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  /* Each person's voice. Speech synthesis gives us pitch and rate; the rest is
   * casting. A wife who speaks a little slower and lower than a servant, a
   * young man who talks fast because he is angry, a girl who is almost
   * whispering. It is crude next to real actors and it is enormously better than
   * five people who sound identical. */
  var VOICES = {
    wife:     { pitch: 0.78, rate: 0.86 },
    butler:   { pitch: 0.66, rate: 0.82 },
    sarah:    { pitch: 0.92, rate: 0.90 },
    son:      { pitch: 0.72, rate: 1.04 },
    daughter: { pitch: 1.16, rate: 0.94 },
    otto:     { pitch: 0.60, rate: 0.84 }
  };

  /* What each person says when you meet them. This is not a promo line - it is
   * their account of the evening, in the words they will use all case. */
  var LINES = {
    wife: 'Otto left this house at a quarter past seven. I watched him go from ' +
      'the sitting room window. Whatever happened afterwards, he was not here ' +
      'when it happened.',
    butler: 'I opened the main gate for Mr. Blackwood at approximately twenty ' +
      'past seven. After that I was in the pantry until the shouting. Nobody ' +
      'was with me, and the pantry has no clock.',
    sarah: 'I served him dinner at a quarter to eight and he barely touched it. ' +
      'I was told to set two places that evening. I did not ask who the second ' +
      'one was for.',
    son: 'I got home at ten to eight and he was not here. His study light was ' +
      'still burning. Nobody in this house ever tells me anything.',
    daughter: 'I was upstairs with my headphones on. I heard a car start outside ' +
      'at about ten past eight, and voices in the study at half past. Two of ' +
      'them.'
  };

  // Case-file context gives each introduction more than a portrait and one line.
  // These details come from the fictional interviews; they do not reveal guilt.
  var PROFILES = {
    wife: 'Otto’s wife was in the sitting room. She remembers his coat, the front door and a tray carried to the study later that evening.',
    butler: 'David Adeyemi looks after the gate, household service and study key. He says he spent part of the evening alone in the pantry.',
    sarah: 'Sarah works in the household. She carried food and set glasses, but says she cannot identify the man she served by his face.',
    son: 'Otto’s son returned during the evening. He remembers the empty chair, the study light and seeing the butler in the corridor.',
    daughter: 'Otto’s daughter was upstairs studying. She heard a car and later heard voices, but did not go downstairs to see who was there.'
  };

  /* A short line from the detective, before the cast starts. It sets the pose
   * the player is now in: you are not being introduced to these people, you are
   * assessing them. */
  var NARRATION = 'Five people were in this house on the night of the fourteenth. ' +
    'Before I ask any of them a single question, I want to see who I am dealing with.';

  /* --------------------------------------------------------------- the scene -- */

  function show(opt, shell) {
    opt = opt || {};
    var CASE = shell.caseData();
    var people = (CASE.suspects || []).slice();
    if (!people.length) { shell.show('suspects'); return; }

    var mount = document.getElementById('dt-root');
    clear(mount);

    var wrap = el('div', 'dt-shell dt-meet');
    var i = 0;
    var met = {};

    /* --- the chapter heading ------------------------------------------------ */
    var head = el('div', 'dt-meet-head');
    head.appendChild(el('p', 'dt-meet-kicker', 'The Blackwood house · 14 November'));
    head.appendChild(el('h1', 'dt-meet-title', 'The household'));
    head.appendChild(el('p', 'dt-meet-lede', NARRATION));
    wrap.appendChild(head);

    /* --- the stage ---------------------------------------------------------- */
    var stage = el('div', 'dt-meet-stage');
    wrap.appendChild(stage);

    /* --- the progress dots -------------------------------------------------- */
    var dots = el('div', 'dt-meet-dots');
    dots.setAttribute('role', 'progressbar');
    dots.setAttribute('aria-valuemin', '1');
    dots.setAttribute('aria-valuemax', String(people.length));
    wrap.appendChild(dots);

    var handle = null;

    function stopVoice() {
      if (handle) { try { handle.stop(); } catch (e) {} handle = null; }
      if (VO) { try { VO.stopAll(); } catch (e) {} }
    }

    function paintDots() {
      clear(dots);
      people.forEach(function (p, n) {
        var d = el('span', 'dt-meet-dot' + (met[p.id] ? ' is-met' : '') +
          (n === i ? ' is-now' : ''));
        d.appendChild(el('span', 'dt-meet-dot-t', p.name));
        dots.appendChild(d);
      });
      dots.setAttribute('aria-valuenow', String(i + 1));
    }

    function paint() {
      clear(stage);
      var p = people[i];
      var voice = VOICES[p.id] || { pitch: 0.85, rate: 0.9 };
      var line = LINES[p.id] || p.hook || '';

      var scene = el('div', 'dt-meet-scene');
      scene.setAttribute('data-meet', p.id);

      /* THE PORTRAIT IS THE GROUND. Not a thumbnail beside text - the person
       * fills the panel, and everything else is set on top of them the way a
       * title card sits on a frame of film. */
      var face = el('div', 'dt-meet-face');
      if (p.portrait) {
        var im = el('img', 'dt-meet-portrait');
        im.src = p.portrait;
        im.alt = '';
        im.setAttribute('aria-hidden', 'true');
        face.appendChild(im);
      }
      scene.appendChild(face);

      /* The scrim is what makes type legible over a photograph without turning
       * the photograph into a grey rectangle. */
      scene.appendChild(el('div', 'dt-meet-scrim'));

      /* The name, the role and the line are ONE caption block at the foot of
       * the frame - not three positioned things that can collide when a line
       * runs long. */
      var plate = el('div', 'dt-meet-plate');
      plate.appendChild(el('p', 'dt-meet-name', p.name));
      plate.appendChild(el('p', 'dt-meet-role', p.role || ''));

      var said = el('blockquote', 'dt-meet-said');
      said.appendChild(el('p', 'dt-meet-words', '“' + line + '”'));
      plate.appendChild(said);
      scene.appendChild(plate);

      stage.appendChild(scene);
      var profile = el('section', 'dt-meet-profile');
      profile.appendChild(el('h2', 'dt-meet-profile-title', 'Case file · ' + p.name));
      profile.appendChild(el('p', 'dt-meet-profile-text', PROFILES[p.id] || p.hook || ''));
      profile.appendChild(el('p', 'dt-meet-profile-note', 'Listen carefully. An account is not the same as proof.'));
      stage.appendChild(profile);

      /* Speak it. Inside a click handler, so the browser allows it. */
      stopVoice();
      met[p.id] = 1;
      if (VO && VO.available()) {
        /* SPEAK() TAKES AN ARRAY OF LINES, ALWAYS - and this line is the one
         * that already got it right. speak() does lines.slice() then reads
         * lines[idx], so a bare STRING yields one CHARACTER per utterance
         * ("n", "h", "l", " "). otto.js was doing exactly that; this is the
         * correct form, kept as the reference for it. */
        handle = VO.speakOnce ? VO.speakOnce(line, voice) : VO.speak([line], voice);
      }

      /* The controls under the scene. A "hear it again" button matters because
       * a spoken line is gone the moment it ends, and the whole point of this
       * screen is that you HEARD something. */
      var row = el('div', 'dt-meet-controls');

      var again = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Say it again');
      again.type = 'button';
      again.setAttribute('data-meet-again', '1');
      again.addEventListener('click', function () {
        if (!VO || !VO.available()) { root.alert('Speech is unavailable on this device. The words remain visible.'); return; }
        if (root.BRYMESound && root.BRYMESound.prefs && !root.BRYMESound.prefs().sound) { root.alert('Turn sound on to hear this introduction.'); return; }
        stopVoice();
        handle = VO.speakOnce ? VO.speakOnce(line, voice) : VO.speak([line], voice);
      });
      row.appendChild(again);

      var next = el('button', 'dt-btn dt-btn--small', '');
      next.type = 'button';
      next.setAttribute('data-meet-next', '1');
      var last = i === people.length - 1;
      next.textContent = last ? 'Open the case' : 'Next';
      next.addEventListener('click', function () {
        stopVoice();
        if (last) {
          /* THE CASE IS OPEN, AND THE CAST IS ON THE BOARD.
           *
           * The ids are passed explicitly because the store cannot know them -
           * it holds progress, not the case file. Without this the board opened
           * with five portraits and five locks. */
          var cast = people.map(function (p) { return p.id; });
          if (State.beginCase) State.beginCase(cast);
          else { var s = State.state(); s.introSeen = true; State.save(); }
          if (shell.afterHousehold) shell.afterHousehold();
          else shell.show('suspects');
          return;
        }
        i += 1;
        paint();
      });
      row.appendChild(next);
      stage.appendChild(row);

      paintDots();
    }

    wrap.appendChild(el('p', 'dt-meet-hint',
      'Their words are spoken aloud. Turn sound on in the header if you cannot ' +
      'hear them.'));

    mount.appendChild(wrap);
    paint();

    /* Every route out of this screen stops the voice. A line still being read
     * over the top of the suspect board would follow the player into a
     * different scene, which is the definition of a loose end. */
    return { stop: stopVoice };
  }

  var api = { show: show, VOICES: VOICES, LINES: LINES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEMeet = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
