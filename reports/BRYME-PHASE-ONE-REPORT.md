# BRYME Games — Phase One: Word Detective

**Status: built, tested, NOT committed.** The brief says not to commit or push
unless instructed, so everything below is in the working tree only.

---

## 1. What was changed

| File | Lines | What it does |
|---|---|---|
| `content/play/cases.json` | 312 | The three cases: story, suspects, puzzles, evidence, solution, explanations. |
| `assets/play-case.js` | 1,102 | The case engine: entrance, lobby, brief, case stages, evidence board, verdict, resolution, archive, ranks. |
| `assets/play-case.css` | 1,163 | The detective identity. Scoped entirely under `.cd-`, loaded on one route. |
| `assets/play-case-boot.js` | 97 | Decides agency vs standalone puzzle, and restores the level map on the standalone routes. |
| `scripts/check-cases.py` | 191 | Validator, wired into `npm run check:play`. |
| `scripts/build-play.py` | edited | The agency page shell; `cases.json` into the deferred payload; `page()` gained styles/body-class. |
| `assets/play-detective.js` | edited | Case context: level by case stage, no auto-advance inside a case, solve handed back, one engine at a time. |
| `assets/play-definitions.js` | edited | Parks the case payload on `window.BRYME_CASES`. |
| `docs/PHASE-ONE-PLAN.md` | 130 | The audit and plan, written before any code. |

**The page is one document with a screen state machine**, not five routes. That
was a deliberate call: the brief forbids reloads between case stages, and a
reload would also restart the audio context and the music. It also means no new
URLs to route, index or break.

## 2. What was preserved

- **All 250 levels.** Not one was edited, moved or deleted. `?level=N` and
  `?daily=1` behave exactly as before, verified separately.
- **The level map** on the standalone routes — all 250 nodes still render.
- **The three games' independent progression.** The case engine writes only
  `bryme.case.v1` and never touches `bryme.play.v1`, so Word Connect and
  Vocabulary Clash are untouched and cannot be corrupted by this work.
- **All three Adsterra units**, same zone IDs, same positions in the DOM.
- **GA4**, the sound/music/haptics stack, the mascot, reduced-motion support.
- **Word Connect and Vocabulary Clash themselves** — not rebuilt, not touched.
- **All existing routes.** `/play/`, `/play/word-connect/`,
  `/play/vocabulary-clash/`, `/play/daily-challenge/`, `/play/profile/`.

**One behavioural change, and it is the transformation:** the bare
`/play/word-detective/` used to be the daily puzzle by accident (that was the
bug you reported). It is now the agency entrance on purpose. The daily is still
at `?daily=1`, which is what the hub's own "today" row links to.

## 3. New systems

**The case engine.** Six screens plus two overlays. State in
`bryme.case.v1` with a defensive sanitiser that mirrors the existing profile
save's approach — a corrupt case save is a blank case save, never a crash.

**Evidence chain.** Five puzzles per case, each referencing a real level id.
Solving the level opens an evidence stamp; the word is the answer the player
earned. Nothing is displayed that the player did not solve.

**The verdict engine.** One suspect, one submit. A wrong verdict is rejected
with that suspect's specific reason for innocence — written per suspect in the
case data — and sends you back to the board. It never names the culprit, and it
never locks the case. The wrong-verdict count is recorded and shown on the
resolution screen.

**Ranks.** Six, derived from closed cases. Never stored, never sold, no
currency. Rookie → Junior at 1 case, Senior at 3, Master at 6, Chief at 10,
Legendary at 15.

**Ranks are a pure function of the save**, which means they cannot be bought,
farmed or migrated wrongly, and resetting storage resets them honestly.

**The rotation invitation.** Full-screen, dismissible, and the dismissal is
remembered forever. `screen.orientation.lock` is attempted once, inside the
Enter tap, and every failure path is swallowed. A phone that will not rotate
plays portrait, which is the whole landscape layout at 390px.

## 4. Existing puzzles reused

Fifteen of the 250 levels, five per case. **No puzzle content was duplicated**
— the case points at a level id and the real engine plays it.

| Case | Levels | Evidence words |
|---|---|---|
| 001 The Blackwood Study | d104, d056, d039, d012, d041 | corpse, insidious, meticulous, wary, vehement |
| 002 The Aurelia Diamond | d025, d081, d051, d047, d037 | obscure, spurious, tenuous, cryptic, cursory |
| 003 The Vanishing of Peter Nwosu | d071, d072, d087, d033, d191 | lament, discern, obdurate, plausible, maze |

The remaining 235 stay in the standalone campaign, untouched.

## 5. How the first case works

Arthur Blackwood, 58, is found dead in a locked study with a glass of port.
Five people had a key. The player solves five puzzles to recover five pieces of
evidence — the body, the method (insidious, no taste, an hour of feeling fine),
the butler's meticulous habit, Arthur's growing wariness, and Thomas's loud
argument — then names who did it.

**The culprit is the butler, David Adeyemi**, and the deduction is not "medical
words, so the doctor":
1. The port was poured and carried by David; nobody else touched the tray.
2. Two glasses went up, one was drunk. The second was washed and returned still
   damp. Nobody washes a glass they have not used.
3. He is the only man meticulous enough to notice a second glass — the habit
   that makes him good at his job is what convicts him.
4. The motive is the codicil: he sat with Arthur every evening while Arthur
   discussed the will, and he was not in it.
5. Thomas's rage is the loudest thing in the case and the emptiest — a man who
   wants witnesses to his temper is building a defence, not a plan.

The doctor is a **red herring with a real explanation**: he forged a
certificate and lied about why he came, but he was in the room until 8:30 and
the port went up after 9. He is guilty of the forgery, not the murder.

## 6. How the evidence and culprit logic were validated

**Mechanically, by `scripts/check-cases.py` — 250 checks, 0 failures:**

- Every puzzle id resolves to a real level in `detective-levels.json`.
- The five ids per case are distinct **and no level is reused across cases**,
  so no two cases hand the player the same answers.
- Exactly one evidence object per puzzle, keyed by level id — so a discovery can
  never exist without a puzzle that earns it, or vice versa.
- The culprit is a declared suspect; **every other suspect has an explanation,
  and the culprit has none** (an alibi for the guilty party is a contradiction).
- `requires` points at an earlier case; numbers ascend and are unique.
- **The solution must name at least three separate evidence labels.** The first
  draft of all three cases failed this and was rewritten — the reasoning quoted
  the evidence's *ideas* without naming it, so a player could not trace the
  argument back to their own board. That is now enforced.
- No evidence label prints the answer the player must find.

**By reading, not by script:** I rewrote the reasoning in each case to walk the
chain evidence by evidence, and each `whyNot` explains the specific reason a
suspect is cleared rather than asserting it. The second and third cases were
built to a different shape on purpose — a locked-room theft solved by "who
controlled the light and why was the stone worthless", and a missing person
solved by "whose story cannot move" — so the reasoning does not repeat.

**What is NOT validated:** I have not asked a human to solve these blind. The
logic holds and the checks pass, but whether a player finds case 1 *easy* and
case 3 *fair* is a playtest question, not a lint question.

## 7. What was actually tested

**370 automated checks, 0 failures** — the full play suite plus 41 new agency
assertions:

```
gameplay        47 passed, 0 failed
mobile         124 passed, 0 failed
experience      50 passed, 0 failed
campaign       149 passed, 0 failed   (was 108 before the agency)
```

The agency assertions walk the real flow: entrance → lobby → brief → five
puzzles → evidence board → wrong verdict → back to board → right verdict →
resolution → archive → next case unlocked → survives reload. They assert that
the stamped words equal the real level answers, that a wrong verdict does not
contain the culprit's name, that every innocent is cleared by name on the
resolution screen, and that the rank advances.

**Also verified by hand in a browser:**
- Entrance, lobby, brief, puzzle, evidence stamp, board, verdict, resolution,
  archive — screenshotted at 390×844 and inspected.
- `?level=1`, `?level=21`, `?daily=1` — all still play as before.
- Portrait: rotation invitation appears, dismisses, stays dismissed.
- **Landscape (844×390):** no invitation, zero horizontal overflow.
- **Reduced motion:** the phone animation resolves to `animation: none`; every
  screen still works.
- **Ads:** all three units present with unchanged zone IDs. The two bands are
  hidden while a case screen is live (the brief forbids ads over puzzle input,
  evidence, suspect selection and verdict), and return to the lobby. They are
  never placed by script, only hidden — the ad loading, IDs and existing checks
  are untouched.
- Zero horizontal overflow at 390px (found and fixed a real 20px overflow from
  a content-box page).

**Site gates, all passing locally:** `check:play`, `check-cases`, `verify:titles`,
`verify:dockets`, `check:links`, `check:brand`, `check:ai`, `validate:contrast`,
`validate-site-quality` (`ok: true`), `verify:allowlist`.
The build is deterministic across two consecutive runs.

**Not run:** `npm test` end-to-end and CI. The full chain needs network access
to third-party hosts that this sandbox blocks — CI is the authority on that, and
I have not pushed.

## 8. What remains incomplete

Honest list, in the order I would do it:

1. **Three cases, not fifteen.** The framework holds more, but the brief's
   ambition is a real library and that is writing, not engineering. I would
   rather ship three that are sound than twelve that are thin.
2. **No playtest.** Nobody has solved these cold. Case 1 is deliberately easy;
   2 and 3 are harder; whether the curve is right is unknown.
3. **The 235 unused levels have no home in the fiction.** They are reachable
   and playable, but they are not cases. Organising them into investigations is
   Phase Two work and would need new stories to wrap them.
4. **No time tracking, accuracy percentages or "previous verdicts" history**
   beyond the wrong-verdict count. The archive shows state and rank; the
   per-case stats the brief lists are not all there.
5. **The case payload travels in the deferred definitions file.** It works and
   is only fetched by this page, but as the library grows it should split into
   its own lazy file.
6. **`orientation.lock` is untested on a real phone.** It is called correctly,
   inside a gesture, with failures swallowed — but this sandbox has no device to
   prove it. The portrait fallback is what is verified.

## 9. Decisions you may want to overrule

- **The bare URL is now the agency.** It had to be — that is the transformation
  — but it does change what an existing bookmark does. Everything it used to
  offer is one click deeper.
- **Ranks are derived, not stored.** Nothing to migrate, nothing to buy, but
  also no history: a rank is where you are now, not what you earned when.
- **Ads are hidden on case screens rather than repositioned.** Reading the
  brief's list of forbidden placements, "not on the play surface at all" seemed
  more defensible than "carefully placed between them".
