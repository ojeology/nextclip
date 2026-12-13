# Phase One — Acceptance Review of the Three Mysteries

A critical read of the case data as a mystery, not as a passing test script.
Every finding below was produced by reading the case file and checking each
claim against what the player can actually see on screen.

**Summary: as written, two of the three cases are not solvable by deduction,
and the third is solvable but has a weak link. The validator could not catch
this because it checks structure, not inference.**

---

## The method used

For each case I asked three questions of every evidence card:

1. **Is it a fact?** Does it name a thing that exists in the story — an object,
   a time, a document, a behaviour — which the player can reason about?
2. **Does it discriminate?** Does it narrow the five suspects, or does it
   concern people who are not suspects?
3. **Does the solution rely on it?** If the final explanation cites something,
   is that thing on the board?

A card that fails (1) is atmosphere. A card that fails (2) is noise. A
solution claim that fails (3) is the game telling you something it never gave
you.

---

## CASE 001 — The Blackwood Study

**Verdict: the solution is reachable, but not from the evidence as written.
The damp glass is the case's only physical proof and it is currently asserted,
not established.**

### What the player receives

| Word | Card | Is it a fact? | Does it discriminate? |
|---|---|---|---|
| CORPSE | The body | Yes — a cause of death | No, it tells you *how*, not *who* |
| INSIDIOUS | The method | Yes — poison, slow-acting | Narrows to "something in the glass" |
| METICULOUS | The butler's habit | Behaviour, not an object | **No — it concerns David only because the label says so** |
| WARY | The weeks before | Mood | **No — a psychological state is not evidence** |
| VEHEMENT | The argument | Yes — a witnessed outburst | Points at Thomas, i.e. the wrong man |

### Finding 1.1 — The damp glass is not in the evidence

This is the specific claim the review asked about, and it does **not** survive.

The solution says:

> "Two glasses went up. Only one was drunk. The second was washed, dried badly,
> and returned to the cabinet still damp — and no one washes a glass they have
> not used."

The player's `METICULOUS` card says only:

> "David is meticulous to the point of irritation: glasses washed and returned
> the same evening, tray polished, count of the decanter checked each night. He
> has never once left a wet glass in a cabinet."

That is a description of David's habit. It does **not** say a second glass was
found. It does not say it was damp. It does not say two glasses went up. The
solution, and the resolution screen, invent the observation at the moment of
revealing it — which is the one thing a fair mystery must never do.

**Is the damp-glass inference itself sound, even if we added the fact?**
Partly, and less than I claimed:

- It is **good evidence that someone else handled a glass**. Two glasses
  returned where one was drunk is a real anomaly.
- It is **not conclusive that David used it.** Anyone with access to the room
  after nine could have moved a glass. What makes it David's is the *washing* —
  nobody else in the house has a reason to wash crockery at eleven at night.
- The claim "no one washes a glass they have not used" is too strong: a
  conscientious butler washes a stranger's glass too. The honest version is
  "David is the only person in that house whose evening routine puts him at the
  sink, and he chose to wash that glass rather than report it."
- **The washing is also, in principle, exculpatory.** A guilty man who wanted to
  destroy evidence would not return the glass to the cabinet; he would pocket
  it. Returning it half-dried is the behaviour of a man tidying a room, not
  hiding a crime — which is exactly why the detail needs a motive attached
  (he was seen with it and had to explain it) rather than standing alone.

So: the inference is usable, but it needs **two** supporting facts that are not
currently in the case — that a second glass existed, and that David's own
account of the evening does not mention it.

### Finding 1.2 — The motive is not in the case at all

The solution says David "had sat with him every evening while he spoke about
those changes" and "when the will was read, David's name was not in it — and
David had been promised the house."

None of this appears in any evidence card, the intro, or any suspect profile.
The `WARY` card establishes only that Arthur feared *someone*. A player who
notes Arthur's fear has four suspects who could be its object, and no way to
choose. **The will is the entire motive and it is invisible until the answer
screen.**

### Finding 1.3 — The puzzle word does not connect to the card

`METICULOUS` is a description of David that equals the answer. Solving the
word "meticulous" and then being shown "David is meticulous" tells the player
nothing they did not already have, and it is not a discovery — it is a
confirmation of a hint. Compare `INSIDIOUS`, where the word *is* the
pathologist's finding: that one works.

### Finding 1.4 — `WARY` concerns the victim, not the suspects

A card about how terrified Arthur was is atmosphere. It cannot discriminate
between five people. It is the one card in the case that a player could delete
without weakening the deduction, which means one of the five puzzles is
decorative.

### Corrections for Case 001

1. **Make the glass a fact, and make it the second card.** Rewrite the
   `METICULOUS` card to actually report the observation: two glasses on the
   tray, one drunk, the second found in the cabinet still damp, and the
   butler's own account mentions only one. Then the washing becomes a real
   deduction: *he reported one glass and there were two*.
2. **Put the will in the case.** Add it to the `WARY` card: Arthur had drafted a
   codicil three weeks ago and told his solicitor he intended to change the
   terms of the household's employment. Now the fear has a shape and a motive
   has a candidate.
3. **Turn `WARY` into something that discriminates.** Rather than "Arthur was
   afraid", make it "Arthur had begun pouring his own drinks and checking the
   locks — behaviour that started the week he first discussed the codicil."
   Now it points at the household, not at the world.
4. **State the discriminating fact for the innocent suspects.** James must be
   excluded by a *time*, not by a category. Currently the reason he is innocent
   ("the port went up after nine") is sound, but it needs the pouring time to be
   a discovered fact, not something the solution asserts.
5. **Soften the absolute claim.** Replace "no one washes a glass they have not
   used" with the defensible version: he washed the second glass and then
   described the tray as having one glass on it. That is a contradiction the
   player can find, not an aphorism they must accept.

---

## CASE 002 — The Aurelia Diamond

**Verdict: structurally the strongest of the three. The chain from lock to key
to control desk to lighting schedule is real deduction and it is all on the
board. Two things are missing: the culprit's link to the key is assumed, and
the motive asserts an act (she wrote the valuation) that the evidence does not
show her committing.**

### What works

- **The lock card is excellent.** "No pick exists, both keys are on a ring in
  the head of security's office" genuinely narrows the field, and it is a fact.
- **The lighting card is excellent.** A planned blackout in the author's
  handwriting is the single best piece of evidence in the whole phase.
- **The control-desk card is excellent.** A cursory check four minutes before a
  blackout is exactly the kind of detail a careful player feels click.
- **The Tobias decoy is genuinely believable** and its refutation is fair: he
  handled the stone on Tuesday with nobody in the room.

### Finding 2.1 — The key is never tied to Adele

The lock card says both keys are "on a ring in the head of security's office".
That places the keys in *a room*, not in *a hand*. Adele runs that office, so
the player is invited to infer access — but the case never states that she
signed out a key, that the ring was in her possession at 23:30, or that the
other key-holder was elsewhere. A player applying the same rigour to Adele that
the case applies to Tobias will notice the gap.

### Finding 2.2 — "She wrote the assessment" is not on the board

The solution's motive — the valuation is inflated and Adele authored it — is
asserted at the resolution screen. The `SPURIOUS` card establishes the stone is
worthless and the policy is for two million; it does not connect the document
to a named person. The player is told at the end who wrote it.

### Finding 2.3 — Pemberton is under-served

The assessor is the one person whose job is beside the case, and he is cleared
by "the case was locked when the lights came back." That is a real argument, but
it only works if we know he did not have a key. The case never says he did not.

### Corrections for Case 002

1. Add one fact to the lock card: the key register. Both keys logged out to the
   head of security, both returned at 23:41. Now the key is in a hand at the
   time of the theft and Pemberton is genuinely clear.
2. Move the valuation authorship into the `SPURIOUS` card: the policy was
   prepared on the head of security's recommendation. Now the motive is a
   discovered fact rather than a reveal.
3. This case needs no structural change. It is the model the other two should
   follow.

---

## CASE 003 — The Vanishing of Peter Nwosu

**Verdict: the least defensible of the three. The player is asked to convict on
demeanour. The strongest physical evidence in the case — the bicycle in dry sand
— is not on the board, and the ledger that supplies the motive is too.**

### Finding 3.1 — Three of the five cards are character judgements

| Card | What it actually is |
|---|---|
| The mother | "She is grieving and has an alibi" — this is a *defence*, not a clue |
| The controller | "He is obdurate and gets angry" — demeanour |
| The account | "His story is plausible, which is suspicious" — a judgement on his story |

A mystery cannot convict someone of murder because he was terse with the
investigator. Real interrogation evidence would be *the story changing*, or
*the story containing a detail only the culprit could know*. As written, the
case's case against Emeka is "he was difficult", which is not a case.

### Finding 3.2 — The bicycle is described as the decisive object and then never used

The solution's fourth step says:

> "the bicycle is the only physical thing in this case that can speak — and the
> bicycle says Peter never walked to that bank."

The card the player holds is the `MAZE` card about the lagoon's creeks. The
bicycle's behaviour in dry sand — the tide washes the bank twice a night, the
impression holding it up was made in dry sand, so it was placed after the water
went back — is the best deduction in the entire phase and it is **not in the
game**. It is in my head, and it appears for the first time on the resolution
screen.

### Finding 3.3 — The motive is invisible

The float being short, the cut ticket stint, the burnt ledger — none of these
appear in any card. The solution leans on them ("The motive is on the water
every night") and the player has never seen them.

### Finding 3.4 — The empty coxswain's seat is asserted, not discovered

It is excellent evidence — it proves the last crossing did not carry Peter — and
the player is told about it for the first time while being told the answer.

### Corrections for Case 003

1. Replace the `LAMENT` card with **the money**: the float was short that night,
   and the ticket roll has a cut stint in it. Motive becomes a fact.
2. Replace the `OBDURATE` card with **the bicycle in the sand**: the tide runs
   twice a night, the sand under the bike was dry and unmarked, so the bike was
   placed after the water went back. The strongest physical clue becomes
   playable.
3. Replace the `PLAUSIBLE` card with **the logbook**: Emeka's own hand records
   Peter signing off at 22:10 and the last boat's manifest showing the crew seat
   empty. Now the contradiction is a document, not a feeling.
4. Keep the `MAZE` card, but let it do its actual job: the lagoon hides a body,
   which is *why* the bike matters.
5. Move "he was difficult" out of the evidence entirely. Demeanour can be flavour
   in a suspect profile; it must not be a clue.

---

## Cross-cutting findings

### A. The five words are not always the five clues

In case 003 the word `PLAUSIBLE` produced a card describing someone else's
plausibility. The player solves a word about language and is handed a judgement
about a suspect. The connection is rhetorical, not evidential.

### B. The game currently tells the player the answer twice

The resolution screen explains the chain the player never had. This is felt as
"unfair" even when the culprit is correct, because the reasoning arrives with
the verdict instead of before it.

### C. No case has a discovery that *eliminates* someone

Every case clears its innocents in the `whyNot` text at the end. A fair mystery
lets the player eliminate at least two suspects *during* the investigation —
that is what makes a verdict feel earned rather than guessed. This is the
single biggest structural improvement available and it does not require new
engine code, only better cards.

### D. The automated validator cannot see any of this

`check-cases.py` enforces that the solution *mentions* three evidence labels. It
has no way to know whether a label contains a fact. That is why 250 checks
passed on cases that a reader cannot solve. **The validator was necessary and
not sufficient, and I should have said so when I reported it.**

---

## Recommended corrections, in priority order

**Tier 1 — needed before human playtesting.** Case 003 is currently unfair;
case 001 cannot be solved from its own board. Both need the changes above.

1. Case 001: surface the second glass, the will, and the pouring time.
2. Case 003: surface the short float, the dry sand, and the logbook
   contradiction; demote demeanour to flavour.
3. Case 002: add the key register and the valuation authorship.

**Tier 2 — strengthens all three.**

4. Give every case one card that **eliminates** a suspect outright.
5. Make each solution's first sentence name a fact the player saw.

**Tier 3 — for the writing phase.** Cases 4–15, using case 002's shape.

All of the above are **content changes to `cases.json` only**. No engine code,
no puzzle changes, no other game touched, no XP changes, no ad changes.
