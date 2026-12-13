# Round 3 — making it a film

The brief, in the user's words:

> *"Lots of things missing Luke meet the characters, the voice over, meet ottoman blackwood"*
> *"The game should feel like a movie scenes with interrogation feeling like a real movie"*
> *"I don't like the black and white colours"*
> *"a pic of all suspects and drawings on the board with lines and how they connect to the case"*
> *"Rich one that is convicted not guilty is crossed"*
> *"you connect words like word cookies"*
> *"Don't make word connect or word vocabularies ad separate games everything is one games connected to solve mystery"*

All six are built. **219 browser assertions pass across 8 suites, 0 failures.**

---

## 1. The household — in colour, in their own voices

Five people, one at a time. A full-bleed colour portrait, the name in the largest
type on the screen, and their account of the night beneath it — spoken in their
own pitch and rate, and also set in type so the scene is complete with the sound
off.

The monochrome palette is gone. Portraits were generated fresh in sodium-amber
and teal, cropped and shipped at 420×420 webp — six frames, ~100KB total, which
matters on a Nigerian mobile connection.

Each voice is a real difference, not a label: the butler at pitch .66 and rate
.82, the son sharp at 1.04, the daughter at 1.16. Verified by spying on what the
engine actually hands the speech synthesiser.

Their five accounts are now **case evidence**, not flavour — the wife's "a quarter
past seven", the butler's pantry with no clock, the daughter's two voices at half
past eight. Every one of them appears later on the board and in the contradiction
rules.

## 2. Otto Blackwood, convicted

The case had a premise and no centre. The player was told a man had been
convicted and never saw him.

He is the prologue now: **landing → Otto → household**. You meet the man the
question is about *before* the five people who have opinions about him, which is
the order a detective forms one.

Staged as the material rather than a conversation, because the player is not his
lawyer and does not get to ask him anything:

- his portrait, desaturated to the grey of a file copy
- the verdict landing across it as a rubber stamp does — once, hard, off-level
- the charge under his name
- two cards in parallel: **the court's sentence** in cold paper with a red edge,
  and **his account** in the warm cream every human statement in this game is
  printed on
- and underneath both, in the detective's voice rather than either of theirs:
  *if he was home until eight, someone in that house has been lying for seven
  months.*

Three beats, in the lowest and slowest voice in the game (pitch .60, rate .84) —
he has said this so often it has gone flat, and the flatness is what should worry
you.

## 3. The board

The evidence screen was a list. It is a wall now.

Cork under a lamp, six faces pinned at known positions, finding cards in the
middle, white string running from each card to whoever said it, and **red string
between accounts that cannot both be true**. Otto sits at the top with a heavy
red cross through his portrait — the one thing on the board that is the state's
opinion rather than the evidence, and it is drawn as an opinion.

It draws only from State, so it cannot show a card the player has not earned. An
empty case renders an empty cork, honestly.

Two layouts, because a coordinate system is not a phone:

- **620px and up** — a fixed 16:10 stage with a `viewBox="0 0 100 100"` overlay, so
  the string stays attached to the pins at every width
- **below 620px** — flow: a grid of faces, then the findings in a column, with the
  string *measured* from the laid-out rectangles after paint

The first attempt shrank the desktop coordinates onto a phone and produced finding
cards sitting on top of three faces with the names cut to "Mrs. Blac…". That is
why there are two layouts.

## 4. The interrogation room

This was the complaint. It *was* a form: a 400px portrait in the top-left corner
and three beige buttons in the middle of a 900px void.

It is a shot now. A fixed-height frame, the suspect filling it under a lamp, the
table edge across the foreground, their name in the lower third, and the
conversation beside the frame on a desk or beneath it on a phone. Questions are
offered as lines of dialogue you are about to say; asking one commits, and the
answer arrives at reading speed while the room holds still.

The mechanic underneath is untouched: the statement is still saved only once its
answer has been read, the unlock is still spent on entry, round 2 is still
filtered by what the player found, and the notebook is still reachable mid-room.

## 5. Word Connect is a wheel you drag

The user asked for this by name twice. It was a row of letter tiles over a text
input: type a word, press Enter.

The implementation is lifted from `assets/play-wordconnect.js`, which has shipped
the Word Cookies interaction for months, so it is proven rather than re-derived —
`positions[]` indexed **by ring slot**, hits resolved with `elementFromPoint`, a
letter usable once per word so a shaking thumb cannot break one, and the trail as
a single SVG polyline with a glowing stroke.

Verified by driving a real pointer: drags form words, and **"pant", "plan" and
"plant" were each accepted by dragging**, completing the round and handing over
the interview unlock.

`touch-action: none` is load-bearing — without it the browser claims the gesture
for scrolling and every swipe on a phone scrolls the page instead of spelling.

Accessibility is not a fake: every letter is a focusable button that builds the
same trail with Enter/Backspace, and a quiet one-line field under the ring takes
typed words.

## 6. Vocabulary Clash stops being a game

This was the clearest violation of the brief: a heading that said "Vocabulary
Clash", ten questions from a general dictionary bank — *"which word fits this
meaning: the savage and excessive killing of many people"* — and then back to the
murder. A standalone quiz wearing the case as a hat.

The case data has always carried `labClues`: words taken **from** each suspect's
own statement with the meaning they carry **in** it. The gate ignored them for a
dictionary. Now:

- the heading is **"Reading the statement"** — the witness will not talk to a
  detective who has not read their account carefully
- every question **quotes the sentence the word came from**, attributed
- distractors are the **same suspect's other words**, so a wrong answer is a
  plausible misreading of that person's testimony
- a miss teaches the meaning instead of just costing a point

Mrs. Blackwood's *"disturbing"* appears under her own line — *"Only the tray. Two
glasses went up to the study at a quarter to nine, and I heard one come down."* —
which is the second glass the whole case turns on.

The suspect cards no longer advertise game names either. They say what the
meeting is: **"Read their account"** or **"Earn their words"**.

---

## Four bugs the work found

The brief asked for scenes, but three of these were things a player could not
have got past.

**`beginCase()` never filled `suspectsActive`.** The meet scene opened the case
without populating the array the board and the gate both read. Result: after
meeting the household, all five suspects were locked and the case could not be
played at all. The old `beginInvestigation()` did this correctly, which is why
the pre-household flow worked and the new one did not.

**`#/landing` pinned returning players to the start.** `show()` writes the hash of
every screen, so a reload after visiting the landing carried `#/landing`. Honouring
that literally meant the guard always allowed it and progress was never resumed.
The landing is the absence of a request, not a destination.

**The board silently rendered empty.** `board.js` captured `root.BRYMEEvidence` at
load time, but is listed *before* `evidence.js`, so the capture was `undefined` on
every page load — and the board drew an empty wall with no error. The worst kind
of bug: it looks like "the player hasn't found anything yet".

**`fourOptions()` dropped the provenance.** The vocabulary gate rebuilt each
question and copied only four fields, so the quoted statement never rendered and
the rebuilt screen still looked like the generic quiz it was meant to stop being.

Plus: the household was firing no funnel event at all — the entrance of the game
was invisible to analytics — and a stale named-area grid for `.dt-room` at 900px
was silently overriding the new room layout.

## Tests

The tests were rewritten to walk the **household and the prologue** instead of the
retired briefing, because a test that drives a screen the game no longer shows is
a test of nothing. A shared `enterCase()` helper now walks both scenes through the
real controls.

Two assertions got stronger rather than weaker:

- the journey test answers the vocabulary gate **by reading the question** and
  asserts that every question quotes the statement it came from
- the resilience test proves the prologue and the household are **complete with
  `speechSynthesis` deleted** — name, charge and account all set in type

## Where it stands

**219 assertions, 8 suites, 0 failures.** End-to-end walk verified frame by frame
with zero page errors: landing → Otto → household → board → reading → room → hook,
three statements recorded.

Screens: `/home/user/tour/film/`, and the board in both layouts at
`/home/user/tour/60-board-desk.png` and `60-board-mob-top.png`.

Commits: `181446b` (household) → `afb13a9` (board + room) → `bdeef67` (Otto) →
`f16bec1` (wheel) → `1d6d2ff` (vocabulary). `main` mirrors `detective-rebuild`;
`archive/pre-detective-rebuild` keeps the old build.

## Still worth doing

Honest list, not a promise:

- **The accusation screen** has not been rebuilt for the film language yet. It
  still reads as a list of names.
- **The laboratory** (building words from statements) is untouched and still the
  plainest screen in the game.
- **The comparison step** works but has no staging.
- Only the first of the two rounds has been played through at length; round 2's
  filtering is tested but has not been *looked at* since the room was rebuilt.
