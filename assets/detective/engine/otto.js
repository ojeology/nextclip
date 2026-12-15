/* Otto Blackwood.
 *
 * THE MAN THE CASE IS ABOUT, AND THE ONE PERSON YOU DO NOT INTERVIEW.
 *
 * The household scene introduces five people who each know a little. This is
 * the sixth, and he is different in one way that matters: he has already been
 * convicted. Not accused - convicted. Sentenced to life. So every screen about
 * him has to carry two things at once, and the whole game lives in the space
 * between them:
 *
 *   THE VERDICT   the court's word, in the court's voice, certain of itself.
 *   THE CLAIM     one paragraph of a man saying he was at home until eight.
 *
 * THE SCENE IS BUILT LIKE A CASE FILE, NOT LIKE A CONVERSATION.
 *
 * You do not get to ask him anything. The player is not his lawyer and this is
 * not an interview - it is the material the detective was handed, and the
 * question of the game is whether the material is enough. So the scene is
 * staged as evidence: the verdict stamped over his face, his claim set in type
 * underneath like a deposition, and the gap between the two stated plainly:
 *
 *   If he was home until eight, he was not where the court says he was.
 *
 * That sentence is the invitation. Then the door closes and the household
 * opens, and the player has an hour to find out.
 *
 * WHY IT SITS BETWEEN THE LANDING AND THE HOUSEHOLD.
 *
 * The old order was: landing -> briefing -> suspects. The player was told the
 * premise but never saw the man, so the case was a puzzle with a missing
 * centre. Now: landing -> Otto -> household. You meet the person the question
 * is about BEFORE the five people who have opinions about him, which is exactly
 * the order a detective forms one.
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

  /* His voice is the lowest in the game and the slowest. He is not pleading and
   * he is not performing: he has said this so many times that it has gone flat,
   * and the flatness is what should worry you. */
  var OTTO_VOICE = { pitch: 0.6, rate: 0.84 };

  /* The case-file beats. Each one is a short line said in his voice; the longer
   * written material is in the DOM, not spoken, so the scene never becomes a
   * wall of speech. */
  var BEATS = [
    {
      key: 'verdict',
      kicker: 'The verdict',
      title: 'Guilty.',
      lines: [
        'Otto Blackwood was convicted of attempted murder on the ninth of May.',
        'The sentence was life. He has served six years.'
      ],
      stamp: 'CONVICTED'
    },
    {
      key: 'claim',
      kicker: 'On the record',
      title: 'He says otherwise.',
      lines: [
        'On the fourteenth of November I was at home between seven and eight in the evening.',
        'I left afterwards to attend a private meeting.'
      ],
      stamp: null
    },
    {
      key: 'stake',
      kicker: 'What it comes to',
      title: 'If he is telling the truth.',
      lines: [
        'Then he was at home until eight, and he was not where the court said he was.',
        'Five people live in that house. One of them has been lying for six years.'
      ],
      stamp: null
    }
  ];

  function show(opt, shell) {
    opt = opt || {};
    var CASE = shell.caseData();
    var claim = CASE.claim || {};
    var mount = document.getElementById('dt-root');
    clear(mount);

    var beat = 0;
    var stop = function () { try { VO.stopAll(); } catch (e) {} };

    var scene = el('div', 'dt-otto');
    scene.setAttribute('data-otto', '1');

    /* ------------------------------------------------------------- the frame --
     *
     * His portrait, full bleed, with the verdict stamped across it in the
     * vocabulary of a court document. The stamp is the one piece of red in the
     * scene and it does not fade in gracefully - it lands, once, like a rubber
     * stamp hitting paper. */
    var frame = el('div', 'dt-otto-frame');
    if (claim.portrait) {
      var img = el('img', 'dt-otto-face');
      img.src = claim.portrait;
      img.alt = '';
      img.setAttribute('aria-hidden', 'true');
      img.decoding = 'async';
      frame.appendChild(img);
    }
    frame.appendChild(el('div', 'dt-otto-lamp'));

    var stamp = el('div', 'dt-otto-stamp', 'CONVICTED');
    stamp.setAttribute('aria-hidden', 'true');
    frame.appendChild(stamp);

    /* The plate: who he is, in type, always - not the animated copy. The animated
     * copy is the beat below; this is the identification. */
    var plate = el('div', 'dt-otto-plate');
    plate.appendChild(el('p', 'dt-otto-kicker', 'The accused · ' + (CASE.episode || 'Episode 1')));
    plate.appendChild(el('h1', 'dt-otto-name', claim.who || 'Otto Blackwood'));
    plate.appendChild(el('p', 'dt-otto-charge',
      'Attempted murder · convicted 9 May · life'));
    frame.appendChild(plate);

    scene.appendChild(frame);

    /* -------------------------------------------------------------- the file --
     *
     * The written material: the verdict at the top, the claim in the middle.
     * This is the part that does not need audio and does not wait for it. */
    var file = el('div', 'dt-otto-file');

    var verdictCard = el('div', 'dt-otto-card dt-otto-card--verdict');
    verdictCard.appendChild(el('p', 'dt-otto-card-k', 'Sentence of the court'));
    verdictCard.appendChild(el('p', 'dt-otto-card-v', 'Attempted murder'));
    verdictCard.appendChild(el('p', 'dt-otto-card-n',
      'He was tried, convicted and sentenced to life. The case is closed, and ' +
      'six years have gone by.'));
    file.appendChild(verdictCard);

    var claimCard = el('div', 'dt-otto-card dt-otto-card--claim');
    claimCard.appendChild(el('p', 'dt-otto-card-k', 'His account, on the record'));
    var q = el('blockquote', 'dt-otto-quote');
    q.textContent = '\u201c' + (claim.text || '') + '\u201d';
    claimCard.appendChild(q);
    if (claim.date) {
      claimCard.appendChild(el('p', 'dt-otto-card-n',
        claim.date + ' · between ' + pretty((claim.from)) + ' and ' + pretty((claim.to))));
    }
    file.appendChild(claimCard);

    /* THE GAP, SAID OUT LOUD.
     *
     * This is the only sentence on the screen that is the DETECTIVE's thought
     * rather than the court's or the prisoner's, and it is set apart because of
     * it. It is also the whole hook of the game, so it gets the brass rule. */
    var gap = el('div', 'dt-otto-gap');
    gap.appendChild(el('p', 'dt-otto-gap-h', 'Which leaves you one question'));
    gap.appendChild(el('p', 'dt-otto-gap-p',
      'If he was at home until eight, then someone in that house has been ' +
      'lying since the fourteenth of November. Five people were under that roof ' +
      'that night, and every one of them has an account of it.'));
    file.appendChild(gap);

    scene.appendChild(file);

    /* ------------------------------------------------------------- the beats --
     *
     * The spoken line, in his voice, with the same three-beat rhythm as the
     * household: say it, hear it again, or move on. A player who does not want
     * the voice gets the text regardless, so the scene is complete without
     * audio. */
    var dock = el('div', 'dt-otto-dock');
    var spoken = el('p', 'dt-otto-said');
    spoken.setAttribute('aria-live', 'polite');
    dock.appendChild(spoken);

    var row = el('div', 'dt-otto-controls');

    var again = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Say it again');
    again.type = 'button';
    again.setAttribute('data-otto-again', '1');
    again.addEventListener('click', function () {
      if (!VO || !VO.available()) { root.alert('Speech is unavailable on this device. The words remain visible.'); return; }
      if (root.BRYMESound && root.BRYMESound.prefs && !root.BRYMESound.prefs().sound) { root.alert('Turn sound on to hear Otto.'); return; }
      speakBeat();
    });
    row.appendChild(again);

    var next = el('button', 'dt-btn dt-btn--small', 'Who is in the house');
    next.type = 'button';
    next.setAttribute('data-otto-next', '1');
    row.appendChild(next);

    dock.appendChild(row);
    scene.appendChild(dock);

    mount.appendChild(scene);

    /* ------------------------------------------------------------ behaviour -- */

    /* Say the current beat, in his voice, and set the same words in type. */
    function speakBeat() {
      var b = BEATS[Math.min(beat, BEATS.length - 1)];
      spoken.textContent = b.lines.join(' ');
      /* AN ARRAY OF LINES, NOT A JOINED STRING - same bug as the household. A
       * string hands the synthesiser one character at a time. Joining the beats
       * also read them as one long unpunctuated run; the array lets the engine
       * advance on each `onend`, which is what makes it sound like a person
       * speaking rather than a machine spelling. */
      if (VO && VO.speak) {
        if (VO.stopAll) VO.stopAll();
        try { VO.speak(b.lines, OTTO_VOICE); } catch (e) {}
      }
      /* The stamp lands with the first beat only. */
      if (b.key === 'verdict') {
        scene.classList.remove('is-stamped');
        /* force a reflow so the animation can replay when revisited */
        void scene.offsetWidth;
        scene.classList.add('is-stamped');
      }
      again.disabled = false;
    }

    /* The next control advances through the three beats and THEN opens the
     * household. Its label says which of the two it will do, because a button
     * that changes what it does without saying so is a trap. */
    function paintNext() {
      if (beat >= BEATS.length - 1) {
        next.textContent = 'Who is in the house';
        next.setAttribute('data-otto-final', '1');
      } else {
        next.textContent = beat === 0 ? 'And he says otherwise' : 'What it comes to';
        next.removeAttribute('data-otto-final');
      }
    }

    next.addEventListener('click', function () {
      if (beat < BEATS.length - 1) {
        beat += 1;
        paintNext();
        speakBeat();
        return;
      }
      /* THE HOUSEHOLD IS NEXT, AND THE CASE IS MARKED AS SEEN.
       *
       * introSeen is NOT set here: meeting Otto is the prologue, not the case.
       * The case opens when the five have been met, and beginCase() is what
       * does it - so a player who leaves at this screen comes back to this
       * screen. The flag only records that they have seen him, which the shell
       * uses to skip the prologue on a later visit. */
      stop();
      if (State) {
        var s = State.state();
        s.ottoSeen = true;
        /* The prologue is not the case: introSeen stays false until the
         * household hands over the cast. */
        s.stage = 'landing';
        try { State.save(); } catch (e) {}
      }
      shell.show('meet');
    });

    paintNext();
    /* Speak the verdict unprompted - this is a scene, and it opens on him. The
     * voice module is gesture-gated by the browser, so if speech is blocked the
     * text is already on screen and nothing breaks. */
    speakBeat();
  }

  /* "19:00" -> "seven in the evening". Times in a case file should read the way
   * a person says them. */
  function pretty(hhmm) {
    if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm)) return hhmm || '';
    var h = parseInt(hhmm.split(':')[0], 10);
    var m = hhmm.split(':')[1];
    if (m !== '00') return hhmm;
    var words = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six',
                 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
    var h12 = h % 12 === 0 ? 12 : h % 12;
    var part = h < 12 ? 'in the morning' : (h < 18 ? 'in the afternoon' : 'in the evening');
    return words[h12] + ' ' + part;
  }

  var api = { show: show, BEATS: BEATS, pretty: pretty };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEOtto = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
