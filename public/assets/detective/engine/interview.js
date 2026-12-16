/* The interview room.
 *
 * One suspect, one round, one question at a time.
 *
 * WHAT CHANGED AND WHY.
 *
 * This used to render the room as a LIST of question buttons with the answer
 * appearing underneath - which is a form. It read as a form because it WAS one:
 * three text boxes, tap one, read a paragraph, tap the next. Nothing on screen
 * said "you are sitting opposite a person who does not want to be here".
 *
 * Now the room is a scene. The suspect's face fills the top of the screen at
 * the size a face should be when you are talking to it. The questions are the
 * only things you can do, and each one is offered as a line of dialogue you are
 * about to say, not a checkbox. Asking it commits: the question goes up, the
 * answer comes back, and the transcript builds underneath like a conversation.
 *
 * WHAT DID NOT CHANGE, DELIBERATELY.
 *
 * The record. A statement is still saved only once its answer has finished
 * arriving (see typeOut's callback), because the notebook should contain what
 * the player actually received, not what they clicked toward. The guard, the
 * unlock spend, the round-2 filtering and the leave-interview rule are all
 * untouched: this was a rebuild of presentation, and the mechanic underneath it
 * was already correct.
 *
 * A confirmed contradiction unlocks the follow-up interview. Questions within
 * the room are not individually gated by contradictions that may themselves
 * require the answer to that question.
 */
(function (root) {
  'use strict';

  var State = root.BRYMEDetectiveState;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  function reduced() {
    return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /* The answer arrives the way speech does: progressively, at reading speed,
   * with the rest of the room held still while it does.
   *
   * A long answer is not typed out - it would take four seconds to start and
   * the player would be reading a frozen half-sentence. Past 260 characters it
   * lands whole, which is also the only correct behaviour under
   * prefers-reduced-motion. */
  function typeOut(node, text, done) {
    if (reduced() || text.length > 260) { node.textContent = text; if (done) done(); return; }
    var i = 0;
    node.textContent = '';
    var t = setInterval(function () {
      i += 2;
      node.textContent = text.slice(0, i);
      if (i >= text.length) { clearInterval(t); if (done) done(); }
    }, 16);
  }

  function show(opt, shell) {
    var State = shell.stateApi ? shell.stateApi() : root.BRYMEDetectiveState;
    opt = opt || {};
    var CASE = shell.caseData();
    var sus = shell.suspectById(opt.suspectId);
    if (!sus) { shell.show('suspects'); return; }

    var round = opt.round === 2 ? 2 : 1;

    /* Being let into a room has a sound, and it is the only cue in the game that
     * is a door. Quiet: it plays while the player is arriving and reading. */
    if (root.BRYMECaseSound) root.BRYMECaseSound.door();

    /* Guard first, consume second. Asking permission and then consuming in the
     * same call would let a refused player lose their unlock for nothing. */
    if (!State.canEnter('interview', { suspectId: sus.id, round: round })) {
      shell.toast('That interview is not open.');
      shell.show('suspects');
      return;
    }
    var resuming = State.state().inInterview &&
      State.state().inInterview.suspectId === sus.id &&
      State.state().inInterview.round === round;
    if (!resuming) {
      State.consumeUnlock();
      State.enterInterview(sus.id, round);
    }

    var s = State.state();
    s.stage = round === 2 ? 'second' : 'interview';
    State.save();

    var questions = (sus.interviews && sus.interviews[round === 2 ? 'second' : 'first']) || [];
    /* The comparison unlocks this person's follow-up interview as a whole.
     * Per-question conflict prerequisites were circular in this case: some
     * required a contradiction containing the very answer they locked. */

    var mount = document.getElementById('dt-root');
    clear(mount);

    var asked = {};
    State.statementsFor(sus.id, round).forEach(function (st) { asked[st.id] = 1; });

    /* ------------------------------------------------------------------ room --
     *
     * THE SCENE, NOT THE FORM.
     *
     * The room is now built as a shot: a lit frame with the suspect in it, the
     * table edge across the bottom of frame, and the detective's questions
     * rising out of the dark underneath like subtitles you can press. The three
     * pieces are siblings inside .dt-room so the CSS can compose them as a
     * stage - picture, table, script - rather than three boxes in a column.
     *
     * Nothing about the mechanic moved: same State calls, same unlock, same
     * save-once-read rule. This replaced presentation only.
     */
    var room = el('div', 'dt-room');
    room.setAttribute('data-room', sus.id);
    if (shell.cinematicInterviews) room.setAttribute('data-cinematic-interview', '');

    /* THE FACE. Big, because this is the one screen in the game where the point
     * is a person. It is decorative - their name is directly beneath it in
     * text - so it carries no alt text rather than a redundant one. */
    var face = el('div', 'dt-room-face');
    /* The lamp over the table. Decorative, no semantics. */
    face.appendChild(el('div', 'dt-room-lamp'));
    if (sus.portrait) {
      var img = el('img', 'dt-room-portrait');
      img.src = sus.portrait;
      img.alt = '';
      img.width = 400;
      img.height = 400;
      img.decoding = 'async';
      img.addEventListener('error', function () {
        face.classList.add('is-fallback');
        face.textContent = (sus.initial || sus.name || '?').charAt(0);
      });
      face.appendChild(img);
    } else {
      face.classList.add('is-fallback');
      face.textContent = (sus.initial || sus.name || '?').charAt(0);
    }
    room.appendChild(face);

    /* WHO IS SITTING THERE, said in the lower third of the frame the way a film
     * names a character - not stamped across their face. */
    var banner = el('div', 'dt-room-banner');
    var bannerName = el('p', 'dt-room-name', sus.name); banner.appendChild(bannerName);
    var bannerRole = el('p', 'dt-room-role', sus.role); banner.appendChild(bannerRole);
    banner.appendChild(el('p', 'dt-room-lede',
      round === 2 ? 'Second interview · the questions they hoped you would not ask.'
                  : 'First interview · ask what you can.'));
    room.appendChild(banner);

    /* The table edge, foreground. It gives the frame a bottom, which is the
     * thing the old layout was missing: without it the suspect floats. */
    room.appendChild(el('div', 'dt-room-table'));

    /* ------------------------------------------------------------ transcript */

    /* The script: everything said, and everything you can still say. Wrapped in
     * one element so the wide layout can place it as a single column beside the
     * frame instead of managing two grid items that must agree about height. */
    var script = el('div', 'dt-room-script');
    room.appendChild(script);

    var dialogueStage = null, dialogueSpeaker = null, dialogueCaption = null, dialogueAccessible = null, dialogueStatus = null, dialogueNext = null;
    if (shell.cinematicInterviews) {
      dialogueStage = el('section', 'saga-dialogue-stage'); dialogueStage.setAttribute('aria-label', 'Current dialogue');
      dialogueSpeaker = el('p', 'saga-dialogue-speaker', 'Choose a question');
      dialogueCaption = el('p', 'saga-dialogue-caption', 'The detective will ask your question.');
      dialogueCaption.setAttribute('aria-live', 'off');
      dialogueAccessible = el('p', 'saga-slide-accessible'); dialogueAccessible.setAttribute('aria-live', 'polite');
      dialogueStatus = el('p', 'saga-dialogue-status'); dialogueStatus.setAttribute('role', 'status');
      dialogueNext = el('button', 'dt-btn dt-btn--small saga-dialogue-next'); dialogueNext.type='button'; dialogueNext.hidden=true;
      dialogueStage.appendChild(dialogueSpeaker); dialogueStage.appendChild(dialogueCaption); dialogueStage.appendChild(dialogueAccessible); dialogueStage.appendChild(dialogueStatus); dialogueStage.appendChild(dialogueNext); script.appendChild(dialogueStage);
    }
    var transcript = el('div', 'dt-transcript');
    transcript.setAttribute('aria-live', 'polite');
    script.appendChild(transcript);

    /* Whatever they have already told you is already in the room. Rebuilding the
     * transcript from saved statements rather than from a session array is what
     * makes coming back from the notebook look like you never left. */
    questions.forEach(function (q) {
      if (asked[q.id]) addLine(q.q, q.a, true);
    });

    var speakerProfiles = {
      wife: { pitch: 0.78, rate: 0.86 }, butler: { pitch: 0.66, rate: 0.82 },
      sarah: { pitch: 0.92, rate: 0.90 }, son: { pitch: 0.72, rate: 1.04 },
      daughter: { pitch: 1.16, rate: 0.94 },
      cole: {pitch:1.02, rate:0.91}, james: {pitch:0.75, rate:0.88},
      grace: {pitch:1.08, rate:0.94}, lena: {pitch:0.96, rate:0.86}, adrian: {pitch:0.8, rate:0.9}
    };
    function speakStatement(text, explicit) {
      var voice = root.BRYMEVoiceover, sound = root.BRYMESound;
      if (!voice || !voice.available()) { if (explicit) shell.toast('Speech is unavailable on this device; the statement is shown in text.'); return; }
      if (sound && sound.prefs && !sound.prefs().sound) { if (explicit) shell.toast('Turn sound on to hear the statement.'); return; }
      voice.speakOnce(text, speakerProfiles[sus.id] || {rate:0.9});
    }
    function voiceButton(turn, text) {
      var play = el('button', 'dt-statement-voice', '▶ Hear statement');
      play.type = 'button'; play.setAttribute('aria-label', 'Hear ' + sus.name + '’s statement');
      play.addEventListener('click', function () { if (shell.cinematicInterviews) { setSpeaker(false); dialogueCaption.textContent=text; dialogueAccessible.textContent=sus.name+': '+text; dialogueStatus.textContent='Replaying this statement.'; } speakStatement(text, true); });
      turn.appendChild(play);
    }
    function addLine(question, answer, instant) {
      var turn = el('div', 'dt-turn');
      turn.appendChild(el('p', 'dt-turn-q', question));
      var a = el('p', 'dt-turn-a');
      turn.appendChild(a);
      voiceButton(turn, answer);
      transcript.appendChild(turn);
      if (instant) { a.textContent = answer; return a; }
      typeOut(a, answer);
      return a;
    }

    /* -------------------------------------------------------------- offering */

    var offer = el('div', 'dt-offer');
    script.appendChild(offer);

    function paintOffer() {
      clear(offer);
      var left = questions.filter(function (q) { return !asked[q.id]; });

      if (!left.length) {
        offer.appendChild(el('p', 'dt-offer-done', 'You have everything they will give you.'));
        return offer;
      }

      offer.appendChild(el('p', 'dt-offer-label', left.length === 1 ? 'One question left' : 'Ask'));

      left.forEach(function (q) {
        var b = el('button', 'dt-ask');
        b.type = 'button';
        b.setAttribute('data-q', q.id);
        // The line you are about to say, quoting it - so the button reads as
        // dialogue rather than as a menu item.
        b.appendChild(el('span', 'dt-ask-q', '“' + q.q + '”'));
        b.addEventListener('click', function () { ask(q); });
        offer.appendChild(b);
      });
      return offer;
    }

    var conversationVoice = null, conversationTimer = null, conversationToken = 0;
    function cancelConversation() {
      conversationToken++;
      if (conversationTimer) clearTimeout(conversationTimer);
      conversationTimer = null;
      if (conversationVoice) { try { conversationVoice.stop(); } catch (e) {} conversationVoice = null; }
    }
    function setSpeaker(detective) {
      if (!shell.cinematicInterviews) return;
      if (img) { img.src = detective ? shell.detectivePortrait : sus.portrait; img.alt = detective ? 'The detective' : sus.name; }
      bannerName.textContent = detective ? 'Detective' : sus.name;
      bannerRole.textContent = detective ? 'Asking the question' : sus.role;
      dialogueSpeaker.textContent = detective ? 'Detective' : sus.name;
    }
    /* One line at a time: actual speech events drive captions and the change of
     * speaker. If speech is muted or blocked, the player reads and advances. */
    function cinematicLine(text, detective, finished) {
      cancelConversation(); var token=conversationToken, started=false, gotBoundary=false, completeText=false;
      setSpeaker(detective); dialogueCaption.textContent=text; dialogueAccessible.textContent=(detective?'Detective':sus.name)+': '+text;
      dialogueNext.hidden=false; dialogueNext.textContent=detective?'Show reply':'Finish reply';
      dialogueNext.setAttribute('data-dialogue-next', detective?'reply':'finish');
      dialogueNext.onclick=function(){ if(token!==conversationToken)return; cancelConversation(); finished(); };
      var v=root.BRYMEVoiceover, sound=root.BRYMESound;
      if (!v || !v.available() || !v.speakCinematic || (sound && sound.prefs && !sound.prefs().sound)) {
        dialogueStatus.textContent='Read the dialogue, then continue.'; return;
      }
      dialogueStatus.textContent='Starting voice. You can continue manually.';
      function valid(){return token===conversationToken && room.isConnected;}
      conversationVoice=v.speakCinematic(text, {rate:detective?.92:(speakerProfiles[sus.id]||{rate:.9}).rate,pitch:detective?.82:(speakerProfiles[sus.id]||{pitch:.9}).pitch,
        onStart:function(){if(!valid())return;started=true;dialogueCaption.textContent='';dialogueStatus.textContent='Voice playing. Continue manually at any time.';conversationTimer=setTimeout(function(){if(valid()&&!gotBoundary){completeText=true;dialogueCaption.textContent=text;}},900);},
        onBoundary:function(e){if(!valid()||completeText)return;gotBoundary=true;var at=Math.max(0,Math.min(text.length,Number(e.charIndex)||0)),end=text.indexOf(' ',at);dialogueCaption.textContent=text.slice(0,end<0?text.length:end);},
        onDone:function(){if(!valid())return;dialogueCaption.textContent=text;cancelConversation();finished();},
        onError:function(){if(!valid())return;started=true;dialogueCaption.textContent=text;dialogueStatus.textContent='Voice unavailable. Read and continue.';}
      });
      if (!started) conversationTimer=setTimeout(function(){if(valid()&&!started){dialogueCaption.textContent=text;dialogueStatus.textContent='Voice did not start. Read and continue.';}},2500);
    }
    function cinematicAsk(q) {
      clear(offer);
      var turn=el('div','dt-turn is-fresh'), question=el('p','dt-turn-q'), answer=el('p','dt-turn-a');
      turn.appendChild(question);turn.appendChild(answer);transcript.appendChild(turn);
      transcript.querySelectorAll('.dt-statement-voice').forEach(function(b){b.disabled=true;});
      if (room.scrollIntoView) room.scrollIntoView({behavior:'auto',block:'start'});
      cinematicLine(q.q,true,function(){
        question.textContent=q.q;
        cinematicLine(q.a,false,function(){
          answer.textContent=q.a;dialogueCaption.textContent=q.a;dialogueStatus.textContent='Reply recorded.';dialogueNext.hidden=true;
          voiceButton(turn,q.a); transcript.querySelectorAll('.dt-statement-voice').forEach(function(b){b.disabled=false;});
          var saved=State.saveStatement({id:q.id,witness:sus.id,date:(CASE.claim&&CASE.claim.date)||'',time:firstTime(q.facts)||'',claim:q.a,question:q.q,answer:q.a,source:round===2?'second':'first',round:round});
          asked[q.id]=1;if(!saved)shell.toast('That statement was already on record.');
          if(saved&&root.BRYMECaseSound)root.BRYMECaseSound.paper();
          if(questions.every(function(x){return asked[x.id];}))showHook();else paintOffer();
        });
      });
    }
    function ask(q) {
      if (asked[q.id]) return;
      if (shell.cinematicInterviews) { cinematicAsk(q); return; }
      // The offer is withdrawn the moment a question is committed: you have
      // asked it, and you cannot ask it again.
      clear(offer);

      var turn = el('div', 'dt-turn is-fresh');
      turn.appendChild(el('p', 'dt-turn-q', q.q));
      var a = el('p', 'dt-turn-a');
      turn.appendChild(a);
      voiceButton(turn, q.a);
      transcript.appendChild(turn);
      turn.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'nearest' });
      // The question tap is the user gesture required by mobile browsers.
      speakStatement(q.a, false);

      typeOut(a, q.a, function () {
        /* The statement is saved when the answer has been READ, not when the
         * question was tapped - the record should exist only once the player
         * has actually received it. */
        var saved = State.saveStatement({
          id: q.id,
          witness: sus.id,
          date: (CASE.claim && CASE.claim.date) || '',
          time: (firstTime(q.facts) || ''),
          claim: q.a,
          question: q.q,
          answer: q.a,
          source: round === 2 ? 'second' : 'first',
          round: round
        });
        asked[q.id] = 1;
        if (!saved) shell.toast('That statement was already on record.');
        /* A statement going on the record is the smallest meaningful event in
         * the game and it had no sound at all. Soft paper, not a chime. */
        if (saved && root.BRYMECaseSound) root.BRYMECaseSound.paper();

        var doneNow = questions.every(function (x) { return asked[x.id]; });
        if (doneNow) showHook();
        else paintOffer();
      });
    }

    function firstTime(facts) {
      if (!facts) return '';
      for (var i = 0; i < facts.length; i++) {
        if (facts[i].kind === 'time' && facts[i].value) return facts[i].value;
      }
      return '';
    }

    function showHook() {
      clear(offer);
      var hook = el('div', 'dt-hook');
      hook.appendChild(el('p', 'dt-hook-label', 'Noted'));
      hook.appendChild(el('p', 'dt-answer-text', sus.hook ||
        'That is everything they will say for now.'));

      var row = el('div', 'dt-briefing-controls');
      var firstComplete = round === 1 && State.allRoundsComplete('first');
      var compareReady = round === 2 && State.storyPhase() === 2.5;
      var next = el('button', 'dt-btn dt-btn--small',
        firstComplete ? (shell.firstRoundLabel || 'Go to the laboratory') : compareReady ? 'Compare the evidence' : 'Back to the case');
      next.type = 'button';
      next.addEventListener('click', function () {
        State.leaveInterview();
        shell.show(firstComplete ? (shell.firstRoundScreen || 'trial') : compareReady ? 'compare' : 'suspects');
      });
      row.appendChild(next);

      var nb = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Open the notebook');
      nb.type = 'button';
      nb.setAttribute('data-dt', 'notebook');
      nb.addEventListener('click', function () { shell.show('notebook'); });
      row.appendChild(nb);

      hook.appendChild(row);
      offer.appendChild(hook);
      hook.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'nearest' });
    }

    paintOffer();
    mount.appendChild(room);

    /* THE NOTEBOOK IS REACHABLE FROM HERE, ALWAYS.
     *
     * It used to appear only after every question had been asked, which is the
     * one moment a player is least likely to want it: mid-interview is exactly
     * when you want to check what somebody else already said. The notebook is
     * read-only and could never let anyone skip a stage, so there is no reason
     * to withhold it.
     *
     * The two room controls are pinned to the bottom of the screen rather than
     * left in the scroll, so a player deep in a transcript does not have to
     * scroll back up to leave.
     */
    var pad = el('div', 'dt-room-pad');
    var nbAlways = el('button', 'dt-pad-btn', 'Notebook');
    nbAlways.type = 'button';
    nbAlways.setAttribute('data-dt', 'notebook');
    nbAlways.addEventListener('click', function () {
      cancelConversation();
      shell.show('notebook', { from: 'interview', fromOpts: { suspectId: sus.id, round: round } });
    });
    pad.appendChild(nbAlways);
    var back = el('button', 'dt-pad-btn', 'Leave the room');
    back.type = 'button';
    back.addEventListener('click', function () {
      cancelConversation();
      State.leaveInterview();
      shell.show('suspects');
    });
    pad.appendChild(back);
    mount.appendChild(pad);
  }

  var api = { show: show };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEInterview = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
