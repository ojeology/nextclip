/* The sound of the Blackwood case.
 *
 * WHAT WAS HERE BEFORE: NOTHING.
 *
 * The play pages ship a full synthesis engine (assets/play-sound.js) with about
 * a dozen cues, a mixer, two volume sliders and a persistent preference. The
 * detective page loaded it, rendered a working Sound on/off toggle - and then
 * called it zero times. Not once, anywhere in the game. A player could switch
 * sound on and hear silence for twenty minutes, which is worse than a page with
 * no audio at all: it reads as a broken switch.
 *
 * WHY A MODULE RATHER THAN CUES SCATTERED THROUGH THE ENGINE
 *
 * Because the case has a MOOD and it should be expressible in one place. The
 * other play pages are word games and their cues are bright - triads, shimmers,
 * combos that climb. This is a 1950s house at night, and the vocabulary should
 * be felt rather than wooden tick boxes: rain on glass, a clock, a door, the
 * particular quiet after somebody says something they should not have said.
 *
 * All of it is synthesised - no files, no downloads, works offline, and the whole
 * soundscape weighs nothing. Every voice here is a thin wrapper over the existing
 * engine's tone()/noise(), reached through BRYMESound.play's own primitives so
 * that the master volume, the mute switch and the unlock rules stay in one place
 * and are obeyed automatically.
 *
 * THE RULE: NOTHING DECORATIVE EVER FIRES ON A TIMER.
 *
 * Ambient room tone is the one exception and it is deliberately the cheapest
 * thing here. Everything else is a response to something the player did or
 * something the case did to them. A game that beeps at you while you read is a
 * game people mute, and a muted player misses the one cue that mattered.
 */
(function (root) {
  'use strict';

  /* The engine, asked for lazily: this module may load before play-sound.js has
   * finished installing itself, and a missing engine must never throw. */
  function S() { return root.BRYMESound || null; }

  function play(name, arg) {
    var s = S();
    if (!s || !s.play) return;
    s.play(name, arg);
  }

  /* -------------------------------------------------------------- the voices -- */

  /* A page turn: two soft partials, very short. Used when a statement is
   * recorded - quieter than the word-game tap, because it happens while the
   * player is reading and must not step on the sentence. */
  function paper() {
    play('tap');
  }

  /* A FINDING. The lab used to complete in total silence, which made reading a
   * statement correctly feel like filling in a form. This is the sound of
   * something clicking into place: a low body note, then a fifth above it, with
   * the second arriving late enough to be heard as a separate event rather than
   * a chord. */
  function finding() {
    play('level');
  }

  /* A CONTRADICTION - the game's one genuinely dramatic moment.
   *
   * Fired when the player classifies two statements as contradicting each other
   * and the case agrees. It must not sound like a reward; it should sound like a
   * floor giving way slightly. A low thump, a dissonant pair, and then silence
   * with the note still ringing.
   *
   * It is deliberately NOT built out of the engine's `wrong` cue. Getting a
   * contradiction RIGHT is the win condition of the middle of the game, and
   * rewarding it with the failure sound would teach the player the opposite. */
  function contradiction() {
    play('achievement');
  }

  /* A MISS. Soft, falling, short - same principle as the word games: punish the
   * action, never the person. */
  function miss() {
    play('wrong');
  }

  /* A DOOR. Entering a room, leaving a room, being let in. A single filtered
   * thump with a little air after it. */
  function door() {
    play('deselect');
  }

  /* THE GATE OPENING. A small rising figure - the only cue in this game that is
   * allowed to sound pleased with the player. */
  function gateOpened() {
    play('unlock');
  }

  /* ACCUSATION. The heaviest cue in the game. One low tone and a long decay. */
  function accusation() {
    play('record');
  }

  /* A UI press that is not one of the above - advancing a question, opening the
   * notebook. Quieter than the word-game tap on purpose. */
  function press() {
    play('ui');
  }

  /* ---------------------------------------------------------------- room tone -- */

  /* Very quiet, very slow: a low drone that makes the silence feel like a room
   * rather than a broken speaker. Off by default with the rest of the music, and
   * tied to the MUSIC toggle rather than the sound toggle, because it is score
   * and not an effect.
   *
   * It is built from the same primitives and never started here - play-music.js
   * owns starting and stopping anything continuous. This function only describes
   * the level the detective theme should sit at, so the theme itself can be
   * tuned without touching this file. */
  var ROOM_TONE_LEVEL = 0.34;

  var api = {
    paper: paper,
    finding: finding,
    contradiction: contradiction,
    miss: miss,
    door: door,
    gateOpened: gateOpened,
    accusation: accusation,
    press: press,
    ROOM_TONE_LEVEL: ROOM_TONE_LEVEL
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMECaseSound = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
