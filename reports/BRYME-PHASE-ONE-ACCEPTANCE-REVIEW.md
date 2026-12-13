# Phase One Acceptance Review — The Three Mysteries

**Scope:** a critical read of Word Detective as a *game*, not as a build.
Nothing was committed or pushed. The case engine was not rebuilt, the 250
puzzles were not touched, and no other game, XP path or ad placement was
changed.

**The headline finding, stated plainly: when this review began, two of the three
cases could not be solved from the evidence the player is given, and the
automated validator reported 250 checks passing on them. The scripts were green
because they check structure. A mystery is not a structure.**

---

## 1. Confirmed strengths

These survived independent reading and should not be changed.

- **The entrance.** A dark room, one hanging bulb, four lines of copy. It
  explains the game in eleven words — *five words unlock each case* — and it
  asks for one tap. It is the strongest screen in the product.
- **The lobby as a desk, not a menu.** One case folder given real weight, the
  rank line, and the closed-case tally. A player knows exactly what to do and
  why they would want to.
- **The evidence card as a physical object.** Word solved → card stamped → card
  filed. The stamp is the single best piece of feedback in the game: it turns an
  abstract word puzzle into a thing you found.
- **Case 002's spine.** Even before correction it was the closest to a real
  detective story, because its chain — no pick exists, both keys are registered,
  the blackout is scheduled, one desk controls the switch — is *all on the
  board* and each link narrows the field. It is the template the other two now
  follow.
- **The verdict that lets you be wrong.** A wrong verdict costs an attempt,
  does not name the culprit, keeps the case open, and is counted. That is how
  you build tension without punishing.
- **The rank ladder.** Rookie → Junior on the first close is immediate and
  legible. Progression is felt within one session.
- **Refusing to pre-reveal answers.** The DOM does not contain the answer before
  the solve, failed rounds withhold the definition, and a failed round never
  prints the solution. That is genuinely well built.
- **The landscape invitation is now an invitation.** After correction (see §6)
  it appears after the player has entered, over a visible lobby, and can be
  declined with one tap without recording a decision.

---

## 2. Logical weaknesses

### 2.1 The invalidator could not see the problem (the root cause)

`check-cases.py` verified that the solution *named* at least three evidence
labels. It could not tell whether those labels contained the fact being claimed.
Both bad cases passed 250 checks while citing evidence that did not exist.

**This is a process finding, not a content finding, and it is the reason the
review was needed.**

### 2.2 Case 001 — The Blackwood Study: unsolvable as written

The solution's proof was: *two glasses went up, one was drunk, the second was
returned still damp, and no one washes a glass they have not used.*

The player's card said only that David *had never once left a wet glass in a
cabinet* — a habit. It never established that a second glass existed, that it
was damp, or that David carried it. The motive (a codicil that cut David out)
appeared in no card at all. The resolution revealed the observation at the
moment of revealing the answer.

Three further faults:

- **Three of five suspects never appeared in any evidence** — the wife, the
  doctor and the teacher existed only in the cast list. A player cannot reason
  about people they have never been shown.
- **Two of five cards were atmosphere**, not evidence: one described the
  victim's fear (a mood), one described the butler's tidiness (a disposition).
- **The `METICULOUS` puzzle gave away its own answer.** Solving the word
  "meticulous" and being shown "David is meticulous" is not a discovery.

**Was the damp-glass inference itself sound?** Partly, and less than claimed.
It is good evidence that someone handled a second glass. It does not by itself
identify David, and "no one washes a glass they have not used" is false as
stated — a conscientious butler washes anyone's. The honest form of the
deduction is the contradiction, not the aphorism: *he described a tray with one
glass on it, and there were two.*

### 2.3 Case 003 — The Vanishing of Peter Nwosu: conviction without evidence

Three of five cards were character judgements ("she is grieving and has an
alibi", "he is obdurate and gets angry", "his story is plausible, which is
suspicious"). The case convicted a man because he was terse with the
investigator.

The strongest physical clue in the phase — the bicycle standing in dry sand
after a tide that runs twice a night — was described as decisive in the solution
and was **not in the game**. The motive (a short float, nine weeks of theft, a
cut ticket stint) was also absent. So was the empty coxswain's seat.

### 2.4 Case 002 — The Aurelia Diamond: sound spine, two missing links

- The key was placed in a *room*, not a *hand*: "both keys are on a ring in the
  head of security's office" invites an inference of access but never states it,
  and never clears the other key-holders.
- "She wrote the valuation" was asserted at the resolution and shown nowhere.
- The Tobias decoy was fair; the Pemberton clearance was not, because the case
  never said he had no key.

### 2.5 Cross-cutting

- **No case let the player eliminate anyone before the verdict.** Every innocent
  was cleared in the end text. A verdict that arrives with its own reasoning is
  felt as unfair even when it is correct.
- **Word-to-clue mapping was sometimes rhetorical.** `PLAUSIBLE` produced a card
  about someone else's plausibility; `METICULOUS` restated its own answer.
- **One card in nearly every case was decorative** — true, well written, and
  deletable without weakening the deduction.

---

## 3. Gameplay usability issues

Found by playing the game as a first-time player at 390×844 with screenshots at
each listed moment.

| Moment | Finding | Severity |
|---|---|---|
| **Agency entrance** | A full-screen **ROTATE YOUR PHONE** veil covered the entrance on first paint, so a portrait visitor's very first sight of the game was a demand to rotate with the entrance copy hidden behind it. The game introduced itself by covering itself up. | **High** |
| **Rotation invitation** | Only one exit ("Continue in portrait"), which permanently recorded a decision the player had not made. No way to reopen it from anywhere in the product. | **High** |
| **Case introduction** | The brief is **1,565px tall on an 844px screen** and `BEGIN THE FIRST PUZZLE` sat at **y=1449** — 600px below the fold, past five full suspect profiles. A first-time player reads three screens of text and asks "what do I do next". | **High** |
| **Lobby** | Four destinations after the fix; previously three. Layout holds at 390px (2×2) and full width (1×4). | ok |
| **Puzzle progression** | The 5-dot progress strip is clear; the word card → evidence card relationship is legible. | ok |
| **Evidence discovery** | The stamp is excellent. The card is re-readable from the board. | ok |
| **Investigation board** | Shows found/not-found clearly. | ok |
| **Suspect selection** | Five suspects, one tap, a confirm step. Clear. | ok |
| **Incorrect verdict** | Rejected, does not name the culprit, counted, case stays open. Correct behaviour. | ok |
| **Correct verdict** | Reaches the close screen; the four innocents are explained. | ok |
| **Resolution** | Well written — but see §2: before correction it was revealing facts rather than summarising them. | **High** |
| **Case archive** | Closed cases are listed with their outcome. Clear. | ok |
| **Next-case unlocking** | Case 002 appears in the lobby once 001 closes. Clear. | ok |

Two smaller notes:

- On the puzzle screen the word "Agency" back-link and the case label are the
  only chrome; a player mid-puzzle has no visible route to the board, which is
  either deliberate tension or a dead end depending on the moment. It was left
  as designed.
- The background music pill and sound pill sit in the top-left of the brief and
  are the first focusable elements a screen reader hits, before the case text.
  Worth revisiting, not changed here.

---

## 4. Suggested corrections

### Applied (all three cases were rewritten)

**Case 001 — made solvable.**
1. `The tray` now reports the observation: two glasses up, one back empty, the
   second found washed, badly dried and still damp, and David's account naming
   one glass. The proof is now a contradiction the player can find.
2. `The codicil` replaces the mood card: the estate cut, the Gatehouse David was
   promised, and the same-week change in Arthur's behaviour.
3. `The body`, `The method` and `The argument` now place **Dr Okoro**
   (examined a living man at 20:30), **Eleanor** (upstairs, never came down) and
   **Sarah Vane** (stock sealed, logged, complete) — so all four innocents can
   be cleared *before* the verdict.
4. **Thomas Bell's** clearance is now a time the player can read: out of the gate
   at 20:20, twenty-five minutes before the pour.
5. The absolute "no one washes a glass they have not used" is gone, replaced by
   the defensible contradiction.

**Case 002 — two links closed.**
1. `The key register` puts both keys in Rourke's possession 22:00–23:41 and
   states plainly that Pemberton has never had one and Marsh is not on the
   access list.
2. `The valuation` ties the policy to the person who recommended and certified
   it, and notes that Ferrer warned the insurers in writing that the stone was
   worth less — which is the last thing a thief would do.
3. `The lighting plan` and `The control desk` now clear the other three by
   physical position at 23:27.

**Case 003 — evidence replaces demeanour.**
1. `The float` (motive: nine thousand short, ninth time, cut ticket stint).
2. `The bicycle` (the dry-sand deduction, plus Tunde's deck log showing no
   bicycle aboard — which also clears Tunde).
3. `The logbook` (the manifest contradiction: one crew, empty coxswain's seat).
4. `The twenty minutes` (the gap, and Bimpe selling the last ticket and leaving
   before it — which clears her).
5. `The water` explains why the bike is the only object that can speak, and ties
   the chart to Emeka. Sentiment is gone from the evidence entirely.

**Rotation (requirement 3).**
1. The invitation no longer fires on mount — it fires inside the entrance tap,
   after the player knows what the game is.
2. It is a scrim over a visible lobby, not a wall.
3. Two exits: **Continue in portrait** (remembers the choice) and **Not now**
   (closes without recording a decision).
4. A new **Display** control in the lobby taskbar reopens it, clears the stored
   dismissal, and restores the prompt. Portrait was never blocked and still
   isn't; the landscape layout is unchanged.

**Brief (a new finding).**
The one action is pinned to the bottom of the viewport, centred on the same
720px measure, with the brief reserving matching bottom padding so the last
suspect scrolls clear. Fixed rather than sticky, because `.cd-app` carries
`overflow-x: hidden` and silently disables sticky positioning inside it — a
detail worth remembering for the next pinned element.

### Recommended but not applied

- **A "no two cards say the same thing" rule.** Not written: it is the sort of
  check that sounds rigorous and mostly produces false failures.
- **Revisiting the sound pills' focus order** on the brief.
- **A hint economy that does not strand the player** — out of scope (no rewarded
  ads), but worth a future design pass.

---

## 5. Issues requiring human testing

The following cannot be settled by any script and are the reason for the
playtest. Full protocol in `reports/PLAYTEST-GUIDE.md`.

1. **Does the tray deduction land as proof, or as a trick?** The card now
   contains the fact; only a reader can say whether it *feels* like evidence.
2. **Do players clear an innocent before the verdict?** The cards now permit it.
   Whether they *notice* is untested.
3. **Is the brief too long for a phone** even with the action pinned? Reading
   five suspect profiles before the first puzzle may still be a wall.
4. **Does the 2×2 taskbar read as a destination or as clutter?** Four items is
   more than the three it replaced.
5. **Does "Not now" vs "Continue in portrait" make sense to a player** who has
   not yet seen the landscape layout?
6. **Is the mystery felt as a mystery** or as five puzzles with a story bolted
   on? This is the make-or-break question and no test in the repo approaches it.
7. **Would a player notice that case 002's culprits-clearance is fair** and case
   001's is now fair too — or does the third card always feel like exposition?
8. **Does the desire to open case two survive a hard first case?**

**The single question to ask every participant:** *"Which card told you it
wasn't the wife?"* If they cannot name one, the innocent-clearing did not land —
whatever the validator says.

---

## 6. Code changes made

No commit, no push. Phase One remains uncommitted by instruction.

### `content/play/cases.json`
All three cases rewritten at the evidence and solution level. Every solution
claim now has a counterpart the player can read. Culprits unchanged
(`david`/`adele`/`emeka`); puzzle assignments unchanged; no puzzle text touched.

### `scripts/check-cases.py` — 250 → 280 checks
Three new rules, each written because it would have caught a real defect here:

1. **Every figure in the solution must appear in player-visible text.**
   *Verified to have teeth:* injecting an invented time (`04:17`) into case 003
   fails the build with `ungrounded: ['04:17']`.
2. **Every suspect must appear in the evidence**, not only in the cast list.
   This is the rule that would have caught "three of five suspects are blank
   slates".
3. **Every card must be used by the solution**, so a card cannot be decorative.

A fourth rule — "the culprit must be mentioned at least as often as any
innocent" — was written, **flagged case 002, and was removed.** It was correct
by the numbers and wrong by the craft: red herrings are meant to be loud, and
the rule would have flattened every future case toward the same shape. It was
replaced with "the culprit must be named in at least two separate cards", which
tests whether the chain closes rather than how noisily.

### `assets/play-case.js`
- Rotation invitation moved from mount to the entrance action; scrim instead of
  wall; "Not now" added; `openDisplay()` added with reopen + Escape + focus
  return.
- `buildBrief()` gained a pinned action bar; `buildLobby()` gained a fourth
  taskbar button.

### `assets/play-case.css`
- `.cd-taskbar` → 4 columns, 2×2 under 460px.
- `.cd-btn-ghost`, `.cd-brief-actions`, `.cd-brief-hint`, `.cd-brief` padding,
  landscape override, `.cd-rotate` scrim.

### Tests
- `scripts/play-tests/rotation.py` (new, 16 checks) wired into `run.sh`:
  entrance not covered, invitation deferred, both exits, reopen from Display,
  flag cleared, invitation returns, no nag loop after reload, portrait and
  landscape overflow.
- `campaign.py`: the stale "all three destinations" assertion was **updated to
  four** — the product changed, so the test changed; the test was not weakened
  to make the product look right.

### Verification

| Suite | Result |
|---|---|
| gameplay | 47 / 47 |
| mobile | 124 / 124 |
| experience | 50 / 50 |
| campaign | 150 / 150 |
| rotation (new) | 16 / 16 |
| **Total browser** | **387 passed, 0 failed** |
| `check-cases.py` | 280 passed, 0 failed |
| verify:titles / verify:dockets / check:links / check:brand / check:ai / validate:contrast / verify:allowlist | all PASS |
| `validate-site-quality.js` | `ok: true` |

### What these numbers do not mean

387 passing checks do **not** mean the mysteries are validated. They mean no
regression was introduced and the new structural rules hold. **Two of the three
cases were unsolvable while every one of 250 checks passed.** The only thing
that found it was reading them, and the only thing that can confirm the fix is
five people who have not read this document.
