# BRYME Detective Games — the "make the game better" build

Thirteen commits from `9cc9bcc`. Every one is pushed; `main` is at `067124d`
and the old tree is still on `archive/pre-detective-rebuild`.

---

## What you asked for, and what it turned into

You said the game was getting better but you wanted it **better** — and then
picked *"all of it"* and *"rebuild what's weak."* So this round was not bug
fixing. Four things were authorised: the interview, the sound, the deduction
screens, the 1280 layout. All four are done. But the honest report is that the
biggest problem was not on that list, and I only found it by playing the thing
end to end.

## The game could not be finished

The suspect board had exactly one button on it: **"Open the notebook."** The
laboratory was reachable only from a ghost link *inside* the notebook, the
comparison had no way back to anything, and the accusation had no way in at all.

So a player who did the sensible thing — question all five people — arrived at a
screen of five cards saying "all statements taken", with nothing to do. The whole
second half of the case, including the only screen it exists for, was behind a
door nobody had a reason to open.

Every test passed through this. Because every test knew where the door was.

**Fixed:** the board now carries the case as explicit steps — evidence, laboratory,
comparison, accusation, notebook — in the order they are played. A step that is
not ready says *what would open it* rather than being absent, so you can always
see the shape of the game ahead of you. A test now asserts the *shape* of that
board, because three separate screens in this rebuild shipped working and
unreachable.

## The case was a memory test, and now it has an evidence board

The Blackwood case turns on two timings five minutes apart. The wife says Otto
left at 7:15. The butler says 7:20. Sarah says he was home at 7:45. The son says
he was absent at 7:50.

Nothing in the game ever showed those numbers together. Each lived in one
statement, twenty minutes of play apart from the next. The actual difficulty of
the middle of the game was holding four numbers in your head — not deduction.

Every statement in the case data already carried its facts: a time, a place, a
thing, a person. **Thirty-seven of them. Not one had ever been displayed.**

The new evidence board groups them by event, so every account of "when Otto left"
lands in one card from every witness at once, with the words it came out of
underneath — and where two people disagree about a time, it says by how much.
*"5 minutes apart"* is the sentence that screen exists to be able to say.

It is careful about the difference between these two things, which was a real bug
before it was a feature:

- two witnesses disagreeing about one event → **accounts differ**
- one witness describing two places at two times → **a timeline, silence**

The first version called both a conflict, and flagged the butler's own afternoon
as a contradiction with himself. On a screen whose only job is telling you where
to press, a false accusation is worse than no screen.

## The laboratory stops asking for synonyms

Its own lede claimed *"every challenge is a word from something a witness actually
said."* I checked. **True of 17 of its 75 challenges.** The other 58 offered a
crossword clue — "Another word for watched", ten letters — for a word that never
appears in the statement printed above it. You were asked to produce *observed*
from testimony that says *"I saw"*. The quotation was wallpaper.

It now asks the real question:

> "Two glasses went up to the study at a quarter to nine, and I heard one come
> down." — **How many glasses came down?** three / none / one / two

The wrong answers are the ones a careless reader actually picks: five or ten
minutes out on the hour (the case turns on five, so 7:15 and 7:20 must be
distinguishable), a place named elsewhere in the same case, the other plausible
count. Reading the sentence is the only way through.

One more of my own errors caught before you saw it: the first version printed
**"the words say this" on the correct option before you chose.** Every question
was one glance and a click. That marker now appears only once the finding is
settled.

## The comparison is a timeline

Seventeen quotations in alphabetical order is a filing cabinet. They are now
stamped with the hour each account fixes and sorted by it, so the night runs down
the page — 7:15, 7:20, 7:45, 7:50, 8:10, 8:30, 8:45 — and a clash is visible
without reading a word.

The decision bar had **no styles at all**. Unstyled markup after seventeen cards
is why the count line read as page furniture and the verdict arrived somewhere
below it. It is a proper pinned bar now.

And finding a contradiction — the biggest thing that happens in this game — used
to be reported by the same grey "AGREED" box as confirming that two accounts
*match*, with "Recorded in your notebook" as a footnote. It now has its own shape:
the accounts that cannot both be true, set against each other with their hours,
then **"These cannot both be true."**

## The game makes a sound

The play pages ship a full synthesis engine — mixer, two volume sliders, saved
preferences — and the detective page loaded all of it, drew a working
**Sound on/off** toggle, and called it **zero times**. Not once, anywhere. You
could switch sound on and hear silence for twenty minutes.

There is a case-specific vocabulary now: paper when a statement is recorded, a
door when you are let into a room, a distinct voice for a finding, and a heavier
one for a contradiction. All synthesised, no files, works offline.

And `play-music.js` has shipped a **"detective" theme** since the play pages were
built — D minor, 62 BPM, a flat-VII in the B section, written in its own comment
as *"one clue at a time"*. The page never asked for it, so it had never been heard
on the page it was written for. One line in `boot()`. The house has a score.

## The desk layout, and three reasons it kept not appearing

At 1280px the game was a 688px column with 296px of empty paper either side.
Fixing that failed three times, and every one was invisible until measured:

1. The shared play layout wraps every page in `.pl-wrap` at `max-width:720px` —
   **two levels above the element I was widening.**
2. `.dt-room` carries its own `max-width:720px` from the phone build, so a
   perfectly correct two-column grid rendered inside a phone-width box.
3. The probe still said 688px after both fixes — **the build had not been re-run**
   and the browser was reading the previous CSS.

The width now goes to things that are side by side in the fiction: the cast as a
grid, the evidence as a wall with the conflict spanning full width, the room with
the person on the left and the conversation on the right. The laboratory stays one
centred column, because a statement is *read*, not scanned.

## The deploy tree was a version behind

Found by cloning the repo fresh and getting a **404** for `/play/detective/`
while every asset it referenced returned 200. Then, once that was fixed, by
noticing the page in the clone drew a masthead with *"THE BRYME"* broken across
two lines — a bug I had already fixed, reappearing.

Same failure as the dead ends: work that exists, is tested, passes, and is not
reachable from where the player actually stands. The rebuilt pages had never been
staged; `public/assets/play-soundui.js` had been edited and never committed, so
the deploy tree served a nine-month-old sound bar.

**This is why the last thing I did was run the whole suite against a clean clone
of what actually ships, not my working tree.** 168 assertions, all green.

## Two faults that only showed up while trying to click things

- The pinned decision bar sat *on top of* the last card of every screenful.
  Scrolling worked; tapping did not.
- The shortlist ("narrow five to three") was rendered into the box that every new
  verdict clears — so it vanished mid-decision, the moment you compared one more
  pair. A choice you are part-way through making is not a verdict.

## Where it stands

| | |
|---|---|
| Assertions | **204**, across 8 suites, 0 failures |
| Clean clone | **168** green — page 200, assets 200, zero failed requests |
| Whole route walked | 5 interviews → both labs → 4 contradictions → shortlist → 3 second interviews → comparison → accusation → **"The case closes. CORRECT."** |
| Widths | 360 / 390 / 768 / 1280, nothing past the right edge |
| Sound | verified firing through the engine, `{sound: true, theme: 'detective'}` |

The ending works. The solution names the pantry alibi, the corridor sighting, the
second glass and the empty sink, lists the four statements that proved it, and
sets up episode 2. State closes at `stage: complete`, accusation recorded correct,
zero page errors.

---

## What I would do next, in order

1. **The gate failure screen is still thin.** Failing a Vocabulary Clash gets you
   "Back to suspects / Try a new set" and nothing else. It is the most-visited
   failure state in the game and it has had no design attention in either round.
2. **"Mr. David Adeyemi" is still unsettled** as the butler's full name — you
   asked me not to rename the culprit silently and I have not, but the case file
   and the accusation screen disagree about how much of his name to use.
3. **The audio needs ears, not assertions.** I can prove every cue fires; I cannot
   prove the contradiction sting sounds right. That needs you.
4. **Episode 2 has a hook and no case.** The ending promises a name you have not
   heard. Nothing behind it yet.
