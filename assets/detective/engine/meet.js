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

  /* Fictional character background, separate from evidence given at interview.
   * The marriage duration is measured at the time of the conviction, six years
   * before this investigation. Neither a personal disagreement nor a role is
   * presented as evidence of guilt. */
  var PROFILES = {
    wife: 'Mrs. Blackwood is Otto’s wife and the mother of their two children. They had been married for nineteen years when he was convicted. Before the incident, their relationship had grown strained and they had argued about money. She knows the household intimately, but the detective must distinguish what she actually witnessed from what she believes.',
    butler: 'Mr. David Adeyemi is the Blackwood family’s butler. He had worked for the household for twelve years before Otto’s conviction, opening the gate, arranging meals and attending to the family’s guests. He continued to manage the daily routines after the conviction. His position means he knows who comes and goes, but familiarity with the house is not proof of a crime.',
    sarah: 'Sarah is a household employee who helps prepare and serve meals. She had worked at Blackwood House for three years before Otto’s conviction and was on duty on the evening in question. The police investigation left her caught between loyalty to the family and her responsibility to describe only what she truly remembers.',
    son: 'Master Blackwood is Otto and Mrs. Blackwood’s son. As a young man he wanted more independence, and disagreements with his father had made the atmosphere at home tense before the incident. He was out that evening and returned later. The detective needs to hear what he personally saw rather than assume a family disagreement makes him guilty.',
    daughter: 'Miss Blackwood is Otto and Mrs. Blackwood’s daughter. She was studying for her examinations around the time of the incident and had heard her family argue about money. The conviction changed her family’s life, and she is still troubled by what she might have missed that evening. Her memories are important, but what she heard is not necessarily what she saw.'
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
    var saved = State && State.state();
    var review = !!opt.review || !!(saved && saved.introSeen);
    var backScreen = opt.returnTo || (saved && saved.accusation && saved.accusation.correct ? 'ending' : 'suspects');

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
      var profileText = PROFILES[p.id] || p.hook || '';
      var first = p.interviews && p.interviews.first && p.interviews.first[0];
      var line = first ? first.a : (p.hook || '');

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

      plate.appendChild(el('p', 'dt-meet-quote-label', 'Their opening statement'));
      var said = el('blockquote', 'dt-meet-said');
      said.appendChild(el('p', 'dt-meet-words', '“' + line + '”'));
      plate.appendChild(said);
      scene.appendChild(plate);

      /* Context comes first: the player learns who this person is before
       * reading the statement. The exact statement comes from the case data. */
      var profile = el('section', 'dt-meet-profile');
      profile.appendChild(el('h2', 'dt-meet-profile-title', 'Meet ' + p.name));
      var description = el('p', 'dt-meet-profile-text', profileText);
      description.setAttribute('data-meet-profile', p.id);
      profile.appendChild(description);
      profile.appendChild(el('p', 'dt-meet-profile-note', 'Background is not proof. Listen, then question the account.'));
      stage.appendChild(profile);
      stage.appendChild(scene);

      function unavailable() {
        if (!VO || !VO.available()) { root.alert('Speech is unavailable on this device. The words remain visible.'); return true; }
        if (root.BRYMESound && root.BRYMESound.prefs && !root.BRYMESound.prefs().sound) { root.alert('Turn sound on to hear this introduction.'); return true; }
        return false;
      }
      function speakText(text, opts) {
        stopVoice();
        handle = VO.speakOnce(text, opts);
      }
      /* Read the background first, then the person's statement in their own
       * voice. Navigation stops both; captions never depend on audio. */
      stopVoice();
      met[p.id] = 1;
      var soundOn = !root.BRYMESound || !root.BRYMESound.prefs || root.BRYMESound.prefs().sound;
      if (VO && VO.available() && soundOn) {
        var personAtStart = p.id;
        handle = VO.speakOnce(profileText, {pitch:0.9,rate:0.94,onDone:function(){
          if (people[i] && people[i].id === personAtStart) handle = VO.speakOnce(line, voice);
        }});
      }

      var row = el('div', 'dt-meet-controls');
      var hearProfile = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Hear background');
      hearProfile.type = 'button';
      hearProfile.setAttribute('data-meet-profile-audio', '1');
      hearProfile.addEventListener('click', function () { if (!unavailable()) speakText(profileText,{pitch:0.9,rate:0.94}); });
      row.appendChild(hearProfile);
      var again = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Hear statement');
      again.type = 'button';
      again.setAttribute('data-meet-again', '1');
      again.addEventListener('click', function () { if (!unavailable()) speakText(line,voice); });
      row.appendChild(again);

      var next = el('button', 'dt-btn dt-btn--small', '');
      next.type = 'button';
      next.setAttribute('data-meet-next', '1');
      var last = i === people.length - 1;
      next.textContent = last ? (review ? 'Return to the case' : 'Open the case') : 'Next person';
      next.addEventListener('click', function () {
        stopVoice();
        if (last) {
          if (review) { shell.show(backScreen); return; }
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
      if (review) { var back = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Back to the case'); back.type = 'button'; back.setAttribute('data-meet-back','1'); back.addEventListener('click', function () { stopVoice(); shell.show(backScreen); }); row.appendChild(back); }
      stage.appendChild(row);

      paintDots();
    }

    wrap.appendChild(el('p', 'dt-meet-hint',
      'Background and statements can be read on screen or heard aloud when your browser supports speech.'));

    mount.appendChild(wrap);
    paint();

    /* Every route out of this screen stops the voice. A line still being read
     * over the top of the suspect board would follow the player into a
     * different scene, which is the definition of a loose end. */
    return { stop: stopVoice };
  }

  var api = { show: show, VOICES: VOICES, PROFILES: PROFILES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEMeet = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
