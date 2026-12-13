# Phase Six — Word Detective: the investigation layer

**Commit `8be2f37`** on `origin/main`, deployed and verified on `thebryme.com`.

Built as one vertical slice: a player can go from the agency to a solved case,
on a phone, with no dead ends and no fake controls. Everything below is
labelled for what it actually is — **implemented**, **tested in a browser**, or
**not done**.

---

## 1. What changed

Word Detective was one mechanic (a timed word puzzle) wrapped in a story. It is
now two mechanics that mean different things, plus the layer that connects them.

| | Before | Now |
|---|---|---|
| Getting to a suspect | free — click a portrait | **Vocabulary Clash, 8/10, fresh round every time** |
| Evidence | five puzzles → five cards → verdict | same puzzles, now **gated behind analysis checkpoints** |
| What a witness tells you | one paragraph per suspect | **structured statements + verbatim wording, per round, append-only** |
| Weighing accounts | a statement-vs-evidence board | **a "can both of these be true?" comparison with a deliberate trap** |
| Second round | didn't exist | **targeted questions that cite other witnesses, own gate, own sentences** |
| Verdict | name a suspect | **name a suspect after answering four evidence questions** |
| Progress | `bryme.play.v1` | plus `bryme.investigation.v1` (both local storage) |

**Case 001 is rewritten in place** — owner decision — from the Arthur Blackwood
murder to the Otto Blackwood attempted murder: a man six years into a sentence
for poisoning a brother who never died, and a butler whose gate log has been
lying for him. Every puzzle id, every evidence id and the same culprit are
preserved, so the shipped case engine, its save format and its tests are
untouched. The old narrative is recoverable from git history.

Cast: **Eleanor** (Marcus's widow), **David** (the butler), **Sarah** (carried
the tray), **James** (the doctor), **Thomas** (the partner) are kept and
rewritten; **Otto** (the convicted man) and **Marcus** (the victim) are added.
Matching portraits for the two new faces were generated in the existing art
direction — the originals were photographs and had no spare frames.

---

## 2. Components reused rather than rebuilt

This was the constraint that shaped the build, so it is worth being explicit
about how little new game code there is.

- **`play-clash.js` (1,150 lines)** — not reimplemented and not rewritten. It
  already drew a fresh ten from tier pools with a per-attempt salt, validated
  that each question's `correct` index points at a usable option, and marked a
  pass at 8/10. Two things were added: a `?gate=` parameter that records the
  verdict, and a Return button. **With no `?gate=` in the URL, nothing about it
  changes.**
- **`play-detective.js` (1,030 lines)** — the laboratory *is* Word Detective.
  It is embedded through `BRYMECaseCtx`, the mechanism `play-case.js` has used
  since Phase Two, with a fresh script injected against fresh markup. The 250
  campaign levels still play by exactly the code that played them. One change
  was needed and is described in §6.
- **`play-case.js`** — untouched. All five puzzles, the evidence board, the
  archive, the two-minute accusation cooldown and the wrong-verdict ad band are
  the shipped behaviour.
- **`play-core.js`** — `state()` / `save()` / `on()` / `fire()` used as-is.
- **`bryme-promo.js`** — still mounts its promotions; the investigation layer
  adds none and removes none.
- **The CSS palette** — the new stylesheet reads the case engine's own custom
  properties, so the two layers look like one product.

---

## 3. The flow

```
agency  ──►  gate  ──►  INTERVIEW   ──►  notebook
   │           │            │
   │           │            └─ statements, round 1
   │           └─ Vocabulary Clash, 8/10, on its own page
   │
   ├──►  laboratory  ──►  Word Detective ×3  ──►  comparison  ──►  second round
   │            (opens at 5 specific statements)      │                │
   │                                                  └─ needs ≥1     │
   │                                                     contradiction │
   └──►  accusation  ◄──  laboratory 2  ◄───────────────────────────────
              │
              ├─ wrong  ──► the gap is explained; nothing is deleted
              └─ right  ──► case closed, next case unlocks
```

Three design rules did most of the shaping:

1. **The phase is derived, never stored.** Whether the player is at the hub, the
   lab, the comparison or the accusation is computed from which statements they
   hold. There is no stage counter to corrupt, so a refresh cannot land anybody
   anywhere they did not earn.
2. **Statements are append-only.** A second interview writes new entries and
   never touches the first, which is what makes the notebook's second-round view
   possible at all.
3. **The comparison asks about the world, not about the author.** "Can both of
   these be true?" — not "did the developer intend a contradiction". So the
   genuine contradictions, the deliberate consistent trap (`c-gate`: 7:15 and
   7:20 corroborate rather than conflict) and a merely unresolved pair are three
   different answers, and the trap teaches instead of punishing.

---

## 4. What the gate actually guarantees

The interrogation gate is the only lock in the feature, so it got the most
hostile testing. It is decided in **one** place, `verdictFor()`, and every door
asks it. A verdict admits a player to one interview only if a round was
completed, scored 8/10 or better, is under ten minutes old, and has not already
been spent on that interview.

Verified against production, each in a fresh browser context:

| Attempted entry | Result |
|---|---|
| fresh 10/10 | opens |
| exactly 8/10 | opens |
| 7/10 | **refused**, with the score |
| 11-minute-old pass | **refused** |
| pass spent on this interview | **refused** |
| hand-typed `?gate=`, no round played | **refused**, lands on the hub |

`tests/phase6-gate.js` pins all seven.

---

## 5. Testing

Everything below was run and observed, not assumed.

**Repo suites** (`bash scripts/play-tests/run.sh` — all pass):

```
gameplay      50 passed, 0 failed
mobile       124 passed, 0 failed
experience    51 passed, 0 failed
campaign     153 passed, 0 failed
rotation     RESULT: PASS
deduction     32 passed, 0 failed
wrongverdict  59 passed, 0 failed
gate           7 passed, 0 failed   (new)
```

**Content validators:** `check-cases.py` 339 checks, 0 failed · `check-play.py`
pass · `check-investigation.py` pass (30 statements, 6 contradictions, cast of 7).

**Repo gates:** `check:play`, `validate:quick`, `check:brand`, `check:ai`,
`check:links` — all pass.

**Clean-clone production build:** `npm run build` from a fresh clone at this
commit, with `SOURCE_DATE_EPOCH` pinned past the allowlist's review date. It
completed, staged the four new assets, shipped `investigations.json` in the
deferred payload, and the resulting pages passed `deduction` (32/0) and
`wrongverdict` (59/0) when served.

**On the live site:** the full journey was driven end to end — agency → gate →
real Clash round → 10/10 → return with the verdict → interview → four
statements stored. Standalone `?level=` and `?daily=1` still open the puzzle and
the investigation layer removes itself from them. Zero horizontal overflow at
320 / 390 / 768 px. No console errors on any screen.

### Bugs this testing found, and what they were

These are listed because they were real, and two of them would have shipped:

- **The comparison verdict was inverted.** "Cannot both be true" was being
  marked wrong on genuine contradictions, and the trap was marked right when
  fallen for. The variable named `truth` meant "they *can* both be true" while
  `claimed` meant "cannot" — the comparison needed the negation.
- **The gate's ten-minute window was not enforced on the URL path.** The "check
  my result" button checked freshness; arriving with `?gate=` did not. A tab
  left open for an hour could walk into a room.
- **The lab ran the wrong checkpoint.** After the first analysis it selected the
  second, which needs evidence the player does not have, and answered a
  *completed* analysis with "not enough evidence yet".
- **My desk card was stealing the case engine's test hook.** "Comparison" sat
  above copy containing "board", and `deduction.py` drives the case engine by
  finding the first button matching `/Board/i`. A suite green for months went
  red against a button it had never heard of. The label is now "Compare
  accounts" — the case engine owns that vocabulary.
- **Sub-11.5px text** in five places, caught by `mobile.py` across four
  viewports.
- **Two duplicate-id collisions** between a lab stage and a case stage
  (`#dt-body`, and the six puzzle nodes), plus a nested `getElementById('dt-…')`
  in `reveal()` that landed in the wrong stage.

---

## 6. The one change to a shipped engine

`play-detective.js` resolved its puzzle nodes with
`document.getElementById('dt-clues')` and five siblings. That is correct when
the page holds one puzzle, and it is what the case engine relies on when it
swaps a stage. It stops being correct the moment a **second** copy of the markup
exists — which the laboratory creates.

The engine now resolves inside the stage it was given, and falls back to the
document. With one stage present those are the same lookup, so the standalone
campaign and the daily behave identically; `campaign.py` (153 checks) and the
`?level=`/`?daily=1` routes confirm it. The alternative — rewriting 1,030 lines
into a re-entrant engine to serve one lab — would have risked the game thousands
of bookmarks point at, to save nothing.

---

## 7. Limitations — stated plainly

1. **Clash is not embedded.** The gate navigates to the real Clash page rather
   than mounting a round inside the agency, because `play-clash.js` is a
   page-level IIFE with no mount API. The round is real and the verdict is real;
   the seam is a page load. Adding a mount API is a contained job if that seam
   ever matters.
2. **The lab reports solves, not failures, from the engine.** Losing an analysis
   is detected by the same terminal signal `play-case.js` watches (disabled input
   + rendered result box) rather than by a callback. That is proven in
   `campaign.py` but it is an observation, not a contract.
3. **The Clash bank is 498 unique questions, not 1,000–5,000.** The prompt's
   target is content work; the engine draws fresh rounds either way, and the
   bank is additive with no code change. This is the largest gap between the
   brief and what shipped.
4. **One case ships.** `investigations.json` has the schema for many and the
   validator enforces it, but case 002 and 003 have no investigation layer yet —
   they keep their Phase Two case-engine experience. The next case unlocks as a
   case; it does not yet open a second investigation.
5. **No save-code export.** Owner decision: local storage only. Clearing site
   data loses progress, and that is the accepted trade.
6. **`bryme.clash.last` is a single slot.** Two tabs playing two gates overwrite
   each other's verdict. The verdict is still validated, so nothing unsafe
   happens; the older tab simply has to play again.
7. **`reports/` is still uncommitted and not gitignored**, as instructed, and the
   ~650 unrelated dirty paths in the working tree were preserved throughout.

---

## 8. Commit

```
8be2f37  fix(word-detective): the statement count fits its frame
b15a7ea  fix(word-detective): one rule decides whether a verdict admits anyone
03a375e  feat(word-detective): the investigation layer
```

Deployed via `f9dcb32..8be2f37` and verified serving. 14 files in the feature
commit, plus the gate test and the two CSS/JS fixes.
