# Playtest Guide — Five First-Time Detectives

**Purpose:** find out whether Word Detective is *satisfying*, not whether it works.
Everything in this document has been checked by a script already. The scripts
cannot tell you whether a case feels fair, so that is the only thing this
session is for.

**Do not read the solutions.** They are in a sealed section at the end and must
stay sealed until every participant has finished. If you read them first you
will lead the witnesses, and the session will produce flattering, useless notes.

---

## Before anyone arrives

- Use the live build. One phone or tablet per player, rotated however they
  prefer — do not seat everyone in landscape, because one of the things being
  measured is whether portrait is genuinely playable.
- Seat players **apart**, and ask them not to talk during the case. A mystery
  discussion becomes consensus in about ninety seconds and then you are testing
  the loudest person, not the game.
- Have a stopwatch and a notepad. The most valuable data in this session is
  *silence and its duration* — the moment a player stops reading and starts
  hunting for something to press.
- Five players, 30–35 minutes each, is enough. You need roughly twenty minutes
  of case time and ten minutes of interview.
- Recruit at least two people who play word games and at least one who does not.
  The non-word-game player is your most useful participant: they will hit the
  assumptions the design has stopped noticing.

**Do not** explain the game beyond "it's a detective game built on word
puzzles". Every sentence you volunteer is information the game was supposed to
supply.

---

## What to observe (observe silently — do not help)

Watch for the following, and write down the timestamp the moment you see it:

| # | Behaviour | Why it matters |
|---|---|---|
| 1 | **Pause before first interaction.** How long between the entrance appearing and the first tap? | Over ~8 seconds means the entrance does not tell them what to do. |
| 2 | **Do they rotate the phone when asked?** Do they *try*, fail, and get stuck? | The invitation must be refusable in one obvious tap. |
| 3 | **On the case brief: do they scroll?** | The begin button is pinned now, but if they scroll past five suspect profiles before touching anything, the brief may be too long for a phone. |
| 4 | **Do they read the evidence cards or dismiss them?** | This is the single most important observation. A player who taps past the card is not investigating, they are grinding. |
| 5 | **Where do their eyes go on the board?** | If they look at colours and layout but not text, the board is decoration. |
| 6 | **Do they go back to re-read evidence?** | This is the healthy signal. A player who never returns to a card is not building a case. |
| 7 | **Do they talk to themselves?** | Murmuring "wait, two glasses" is the sound of a mystery working. Silence during the verdict screen is the sound of it not. |
| 8 | **When do they stop and look for something to press?** | Log the screen. That is a dead end, whatever the layout review said. |
| 9 | **Do they pick the culprit deliberately or by elimination?** | Deliberate = the case worked. Elimination with a shrug = they never found the proof. |
| 10 | **Wrong verdict first?** | Excellent. Do not console them. Note whether the game's response makes them want to try again or makes them want to stop. |
| 11 | **Do they read the resolution screen or skip it?** | If they skip, the explanation arrived too late to matter. |
| 12 | **After the case closes, do they open the next one unprompted?** | This is your desire-to-continue measure, and it is worth more than any survey answer. |

### The two specific things this session exists to answer

**A. Is the butler case solvable from the evidence?**
Watch the third case of the Blackwood Study. The player should be able to
eliminate Thomas Bell (left at 20:20 entirely), Dr Okoro (at the house at
20:30), Eleanor (upstairs) and Sarah Vane (sealed stock) **before** they name
anyone. If at the verdict they say "I guessed" or "I just picked the butler
because butlers do it", the case is not solving — regardless of whether they
were right. Ask: *"which card told you it wasn't the wife?"* If they cannot
name one, the innocent-clearing did not land.

**B. Does the damp second glass read as proof or as a trick?**
Ask, without leading: *"what did the second glass tell you?"* A satisfied player
says something like "he said one glass and there were two." A suspicious player
says "I don't know, it seemed like it was supposed to mean something." The
second answer means the card's `weight` line is doing the work instead of the
detail line.

---

## Interview — ask after the case is closed, never during

Ask these in order. Give the player silence to think; do not fill it.

**Fairness (the core measure)**

1. In your own words, why did you name the person you named?
2. Was there a moment where you felt certain? What was on screen?
3. Was there a moment where you felt you were guessing? What was on screen?
4. Did the game ever tell you something at the end that you hadn't discovered
   yourself? *(This is the fairness question. Any "yes" is a defect.)*
5. Could you have cleared the innocent people before the verdict, or did the
   game clear them for you?

**Difficulty and pacing**

6. Did any of the five puzzles feel like a chore rather than a clue?
7. Did you ever forget which words you had already found? Where did you look to
   check?
8. Did you ever want a hint? Did you look for one? Did you find one?

**Comprehension of the frame**

9. What was the evidence board for?
10. Did the case ever feel like five puzzles with a story bolted on?

**Desire to continue**

11. Are you going to open case two? *(Ask, then watch whether they actually do
    it — the answer that matters is the behaviour, not the word.)*
12. What would you tell a friend this game was? *(If they describe it as "a word
    game", the detective framing has not landed. If they describe it as "a
    murder mystery you solve with words", it has.)*

---

## Scoring: was the mystery fair?

Score each player on this, and treat a failure as a defect in the case, not in
the player.

| Marker | Fair | Borderline | Unfair |
|---|---|---|---|
| Names the culprit with a specific card as reason | ✔ | | |
| Names the culprit but cannot cite a card | | ✔ | |
| Guessed / "process of elimination" with no reason | | | ✔ |
| Cleared an innocent *before* the verdict, unprompted | ✔ | | |
| Only understood why the innocents were innocent at the end | | ✔ | |
| Feels the resolution revealed something new | | | ✔ |
| Wanted to keep playing after the close | ✔ | | |

**A case passes the fairness bar only if every player who solved it can name
the card that proved it, and at least three of five can name a card that
cleared an innocent.** Anything less means the evidence is not doing the work.

---

## Spotting a confusing puzzle stage

The word puzzles themselves were not changed and are not under review, but the
*stage around them* is. Watch for:

- **Reading the clue but not the slots** — they cannot tell how long the answer
  is. Count the seconds until they start typing.
- **Typing in the wrong place** — the input is not obviously the input.
- **Not noticing a clue was added** after a failed attempt.
- **Tapping the evidence card away** before reading it, then not knowing how to
  get it back. *(If they cannot find it again, that is a real defect: the card
  must be re-readable from the board.)*
- **Losing track of 1 of 5.** Note whether they can tell how much is left
  without leaving the puzzle.

For each, log: screen, what they said, and how long they were stuck. Stuck over
30 seconds with no text on screen explaining the state is a defect, not a
preference.

---

## After all five players

Do not pool the numbers yet. Read the five interview sheets in one sitting and
write down:

1. **The card nobody mentioned.** If a piece of evidence is never cited by
   anybody, it is decorative and should be cut or rewritten.
2. **The card everybody mentioned.** That is your load-bearing clue. It should
   be the one the solution is built on. If it is not, the case is solving by the
   wrong route.
3. **The screen where more than two people stalled.** One stall is the player.
   Two stalls is the screen.
4. **The first "how was I supposed to know that?"** Write it down verbatim. That
   sentence is the whole point of this session.

Only then read the sealed solutions below and check whether the card that
everybody cited is the one the case was designed around.

---

## Desired outcome of this session

Not "did it work" — it works, there are 387 automated checks. The outcome is a
short list of sentences like:

> *"Three of five players could not say which card cleared the wife."*

That is a finding worth a rewrite. "Players enjoyed it" is not a finding, it is
a mood.

---
---

# ⚠ SEALED — DO NOT READ BEFORE THE SESSION

**Solutions. Reading this first invalidates the entire session.**

<details>
<summary>Open only after all five participants have finished</summary>

**Case 001 — The Blackwood Study.** David Adeyemi, the butler. Two glasses went
up on the tray; one came back empty, the second was found washed and still damp
in the sideboard cabinet, and David's own account mentions one glass. The
codicil three weeks earlier cut the staff out of the estate, including the
Gatehouse he had been promised. Bell left at 20:20, Okoro examined a living man
at 20:30, Eleanor was upstairs, Vane's chemistry stock was sealed.

**Case 002 — The Aurelia Diamond.** Adele Rourke, the head of security. Both
keys were in her possession from 22:00 and returned at 23:41. The forty-second
blackout is in the maintenance schedule in her handwriting and initialled. She
logged a cursory check at 23:27 and left the desk. The stone is a composite
insurance fraud on a policy she recommended and certified.

**Case 003 — The Vanishing of Peter Nwosu.** Emeka Bello, the night controller.
He signed Peter off at 22:10 in his own hand after a twenty-minute gap in the
ticket log; the manifest shows the boat left with one crew and an empty
coxswain's seat. The float was nine thousand naira short for the ninth time. The
bicycle was placed on dry sand hours after the tide, so Peter never crossed.

</details>
