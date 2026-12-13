# BRYME — Phase Four delivery report

**Wrong accusation, evidence-based verdict, two-minute cooldown, and the ad on the verdict screen**

Date: 2026-12-12
Base commit: `9162693` (HEAD == origin/main)
Status: **pushed and live in production.** `1309260` on top of `9162693`.
Final verification run: 2026-12-12, after the consolidations described in §14.

**Owner decisions recorded at sign-off:**
- The band stays hidden when Adsterra returns no creative; it appears normally when a creative
  fills. **Do not reverse.**
- The no-fill fix stays scoped to `.cd-body`. Site-wide advertising behaviour is **not** to be
  changed in this phase.
- `reviewedAt: 2026-12-12` is accepted.
- The 641 unrelated dirty paths must remain untouched — verified, see §14.

---

## 1. What was asked, and what is now true

| # | Requirement | State |
|---|-------------|-------|
| 1 | A dedicated wrong-verdict screen | **Implemented and tested** |
| 2 | An evidence-based explanation for every innocent, every case | **Implemented and tested** (11 innocents, 3 cases) |
| 3 | A 120-second cooldown persisted as an expiry timestamp | **Implemented and tested** (survives reload, new page, browser close) |
| 4 | The board stays fully usable during the cooldown | **Implemented and tested** |
| 5 | A confirmation step before the accusation counts | **Implemented and tested** |
| 6 | The correct accusation is undamaged | **Verified** (existing close, rewards, rank all intact) |
| 7 | Ad at the bottom, existing approved unit only | **Implemented and tested** — see §7, including one upstream issue |
| 8 | Visuals fit the existing design | **Implemented**, screenshots in `reports/phase4/` |
| 9 | Analytics, the seven named events, no PII | **Implemented and tested** — all seven fire exactly once per action |
| 10 | The 20 numbered test items, deterministic clock | **Implemented** — suite never waits two real minutes |
| 11 | This report | — |

**Nothing in this phase has been committed or pushed.** Per §14, that waits for your explicit approval.

---

## 2. Architecture: how the wrong-verdict screen works

The game is one file, `assets/play-case.js`, built around a single `show(which)` renderer that
tears down the current screen and builds the next one from data. Phase Four adds a screen and
gates an existing one; it does not add a second app.

```
accuse()  ──▶  confirmation sheet  ──▶  judge(sid)
                                          │
                        ┌─────────────────┴──────────────────┐
                   correct                              wrong
                        │                                    │
                  buildClose()                    startCooldown(caseId)
                  (unchanged)                     rec.wrongVerdicts += 1
                                                  showVerdictWrong(suspect)
                                                            │
                                                    show('wrong')
                                                            │
                                                    buildWrong()
```

**The new screen** (`buildWrong()`, `showVerdictWrong()`) renders, in order:

1. `ACCUSATION REJECTED`
2. `Not <full name>.` — the accused, with their existing portrait and their role
3. `WHY THE EVIDENCE REJECTS THIS` — the explanation, from case data
4. `WHAT THIS MEANS` — the plain conclusion, fixed wording, no invented facts
5. `NEXT ACCUSATION AVAILABLE IN` + `mm:ss`
6. A sentence telling the player their investigation continues
7. `RETURN TO INVESTIGATION`
8. The ad band (last thing on the screen, permitted only here)

**Why the explanation cannot be invented.** It is not generated prose. Each case carries a
`solution.whyNot` map with one entry per innocent and deliberately none for the culprit. The
screen reads `solution.whyNot[suspectId]`. If the key were ever missing it falls back to a
neutral sentence rather than to a guess.

**The two things that were wrong before this phase**, both now fixed:

- *Eleanor's explanation was dishonest.* It cleared her with an alibi the case data explicitly
  says is unconfirmed ("upstairs with a migraine and never came down"), i.e. it awarded her a
  perfect alibi the brief forbids. Rewritten to clear her on **means** instead: the tray carried
  two glasses up and the tray was carried by the person whose job is carrying trays. Her missing
  alibi is now stated as missing. Supporting text in `d039.detail`, `d039.weight` and
  `solution.reasoning[1]` was adjusted to match; culprit, puzzles, answer and difficulty did not move.
- *Case 003's `whyNot[tunde]` leaked the culprit.* It read "the manifest that damages Emeka".
  Rewritten to "a crew-rotation problem and the office's to answer for - not his". This was found
  by a new automated leak check (below), not by reading.

**Distinguishing elimination from failure to establish guilt.** The `WHAT THIS MEANS` block says
plainly: *"The evidence you have recovered does not support <name> being responsible. That is not
the same as being cleared of everything - it means this theory does not fit what is on the
board."* The per-suspect text does the same work case by case. Eleanor is the model: "So she is
not cleared by an alibi; she has not got one."

---

## 3. Changed files

| File | Change |
|------|--------|
| `assets/play-case.js` | +544/−43. New: `COOLDOWN_MS`, `now()` with a test seam, `cooldownLeft` / `startCooldown` / `clearCooldown` / `mmss`, `buildWrong()`, `buildCoolBlock()`, `buildGameAd()`, `confirmAccusation()`, `showVerdictWrong()`, one 250 ms ticker, board lock, verdict gate. Schema bumped to `v:2` with `cd: {}` sanitised on load. `buildVerdict()` guarded against no-case. |
| `assets/play-case.css` | +220. New `.cd-wrong-*`, `.cd-cool*`, `.cd-confirm*`, `.cd-btn.is-locked`, `.cd-ad*` blocks. Ad visibility scoped per screen. |
| `assets/adsterra-loader.js` | +111/−9. `load()` is no longer a one-shot; per-slot dedupe; `rescan()`; no-fill handling. Details in §7. |
| `content/play/cases.json` | Eleanor's `d039.detail`, `d039.weight`, `whyNot.eleanor`, `solution.reasoning[1]`; `whyNot.tunde` leak removed; `d072` and the matching reasoning line made self-consistent (see §10). |
| `scripts/check-cases.py` | +97. Five new rules: `whyNot` completeness, no culprit id in any `whyNot`, no stray proper noun absent from the case corpus, minimum substance, alibi-upgrade. **342 checks.** |
| `scripts/play-tests/wrongverdict.py` | **New.** 59 browser checks covering brief items 1–19 plus analytics and no-fill. |
| `scripts/play-tests/deduction.py` | Wrong-verdict block now drives the new screen. 32 checks. |
| `scripts/play-tests/campaign.py` | Same reconciliation; 152 checks. |
| `scripts/play-tests/run.sh` | Adds `wrongverdict.py`. |
| `content/index-allowlist.json` | `reviewedAt` 2026-12-05 → 2026-12-12 (clock drift in this environment; see §11). |
| `public/assets/*` | Built copies of the three asset files, synced by hand rather than by a full `npm run build` so that unrelated uncommitted writers output was not rebuilt underneath you. |

`public/play/word-detective/index.html` is **unchanged**: the page still carries the two approved
Adsterra units it already had, and **zero AdSense**.

---

## 4. How the cooldown persists

Storage is one key, `bryme.case.v2`, holding `{ cases: {...}, cd: { caseId: expiryEpochMs } }`.

- `startCooldown(cid)` writes **`now() + 120000`**. It stores an expiry, never a countdown.
- Every read recomputes `expiry − now()`. There is no decrementing counter anywhere, so a reload,
  a tab switch, a return to the board, or a browser restart all produce the same remaining time
  from the same clock.
- Expiry is **per case**. Case 001 being locked leaves 002 and 003 untouched; this was verified
  directly (`left1: 118479ms`, `left2: 0`).
- Every wrong accusation **restarts a fresh full 120 s**, per the brief.
- A correct accusation **clears** it (`clearCooldown`).
- Expiry is handled by the ticker: the control relabels itself and re-enables **without a refresh**.
- **One interval, one variable.** `startCoolTicker()` always stops the previous ticker first, so
  browsing the board repeatedly cannot leave three timers writing to a detached node.

**Verified:** the expiry timestamp is byte-identical across a reload; a second page in the same
context sees the same countdown; the countdown does not restart when the player returns to the
board (`after_board ≤ before`, and `> 100000`).

**Honest limitation:** this is `localStorage`, which is per-browser-profile. Clearing site data,
a private window, a different browser or a different device all bypass the cooldown. It is a
game-rule timer, not a security control. Anyone who wants to reset it can, in one click, from
DevTools.

---

## 5. The board during a cooldown

Every card, every suspect, every statement, every "READ IN FULL" is untouched and interactive —
the cooldown gates **the accusation and nothing else**. Two visible changes:

- A countdown panel above the call to action: `NEXT ACCUSATION AVAILABLE IN 01:50`.
- The call to action reads `ACCUSATION LOCKED · 01:50` and is inert.

At expiry the panel hides and the button becomes `GO TO THE VERDICT` **in place**, without
re-rendering the board — re-rendering would throw away the player's scroll position mid-card.
Screenshot: `reports/phase4/04-board-in-cooldown.png` (locked) and `06-board-unlocked.png`.

---

## 6. Confirmation step

Pressing `SUBMIT THE VERDICT` opens a sheet reading `FINAL ACCUSATION` / *"You are about to accuse
<name>. If the evidence does not support it, the case stays open - but the next accusation will
have to wait."* with **`REVIEW EVIDENCE`** and **`CONFIRM ACCUSATION`**. Only the second counts.
The accusation is recorded, and the cooldown begins, at confirmation — not at the first tap.
Screenshot: `reports/phase4/02-confirm-sheet.png`.

---

## 7. The ad: placement and policy verdict

**Which unit.** The existing, owner-approved Adsterra display banner (300×250,
key `10aeabc178d8691f3dd0b82be8a9fc98`). No new zone, key, network or script. AdSense remains
impossible (`nativeSlotId: ""`), unchanged by this phase.

**How it is mounted.** `buildGameAd()` emits a normal `.adband-slot[data-ad-kind="display"]`
carrying the same `data-ad-src` and `data-ad-key` as the existing display unit, so it rides the
same consent gate and the same loader as every other unit on the site. It is the **last** element
on the screen: 26 px clear of `RETURN TO INVESTIGATION`, labelled `ADVERTISEMENT`, 300×250, and it
appears on **no other case screen** — verified empties on case opening, suspects, puzzle, verdict
and board.

**One creative, one request.** Page load = 1 request / 3 iframes. Wrong screen = **+1** request,
1 iframe in the slot, slot children `[1, 1, 0]`. Revisiting adds nothing. `rescan()` is called
twice per accusation and the per-slot `children.length` guard makes it idempotent.

**Three loader bugs were found and fixed by measurement, not by reading:**

1. `load()` was a page-level one-shot (`if (done) return`), so a unit mounted after
   `DOMContentLoaded` could never load. `done` now only records that the gate opened; per-slot
   dedupe does the real work.
2. With the one-shot removed, a rescan **re-filled bands that already had a creative** (+2
   iframes, 3 requests). Fixed with `if (slot.children.length) return;`.
3. The nudge fired before the node was attached, so the loader never saw it. The rescan now runs
   inside `show()` **after** the tree is mounted, which also covers direct entry to the screen.

**One upstream problem you should know about.** While taking the screenshots I found the slot
holds a correct 300×250 iframe, with the correct `atOptions`, running the correct `invoke.js`
(HTTP 200) — but **the network paints nothing into it.** I proved this is not my integration:

- Identical behaviour on **production** (`thebryme.com`), in the pre-existing page band, over 18 s;
- Identical behaviour on a **bare test page** with no CSP, no project loader, just the documented
  `atOptions` + `invoke.js` snippet;
- `invoke.js` loads (`onload` fires) and then requests **no creative at all** — no second request
  to any ad host.

So: the unit is wired correctly and the network is declining to fill for these clients (likely
sandbox/datacentre traffic, and plausibly for the same reason in some real regions).

**What I did about it, and its limit.** The brief forbids "fake or empty placeholder", so a no-fill
must not leave a labelled void. `adsterra-loader.js` now marks a band `data-ad-empty` and reveals
it **only** when a creative actually appears; `play-case.css` hides the marked band. Result:
no creative → no band at all (0 px); creative appears at 1 s or 5 s → band appears, correctly
placed. Verified both ways, and locked down by two tests (18a–c, 21/21b).

**This is now the agreed behaviour (owner decision, 2026-12-12):** the band stays hidden when the
network returns no creative, and appears normally the moment a creative fills. In this environment
the ad never paints, so it is invisible on the wrong screen here; on a visit where Adsterra fills,
the band shows in the position screenshotted. Both halves were verified after the final code
change: no-fill → `display:none`, 0 px, at 1.6 s and again at 11 s; a creative painted
immediately → visible, 291 px; a creative painted 4 s late → visible, 291 px.

**Regional limitation, unchanged from before:** this placement sits inside the same consent gate as
every other unit. A visitor in the EEA/UK/Switzerland who does not grant ad consent gets no band —
correctly — and therefore no revenue from those visitors on this screen either.

**Ad policy checklist:** bottom placement ✔ · clear of all controls ✔ · labelled `ADVERTISEMENT` ✔ ·
not disguised as UI ✔ · no forced refresh ✔ · no duplicate script or unit ✔ · same approved key ✔ ·
no AdSense ✔ · no new network ✔ · nothing on the puzzle/verdict/board screens ✔.

---

## 8. Analytics

Seven events, all fired from the game's existing `track()` — no new provider, no new SDK.

| Event | When | Properties |
|---|---|---|
| `detective_new_accusation` | on `CONFIRM ACCUSATION` | `game_name`, `case_id`, `accused`, `attempt_number` |
| `detective_correct_accusation` | correct verdict | + `first_try` |
| `detective_wrong_accusation` | wrong verdict judged | `attempt_number` = total wrong verdicts |
| `detective_wrong_verdict_view` | the screen is on the glass | + `seconds_left` |
| `detective_cooldown_started` | cooldown armed | + `seconds: 120` |
| `detective_return_to_board` | `RETURN TO INVESTIGATION` pressed | + `seconds_left` |
| `detective_cooldown_completed` | countdown reaches zero | `case_id` |

**No PII:** suspect ids are first names from the case files, case ids are `case-001`, durations are
integers in **seconds**. A test asserts every string value is ≤ 40 characters and that every event
carries `game_name`.

**Two bugs found here too:**

- `detective_wrong_verdict_view` was never emitted at all. Added at the point the screen mounts.
- `detective_cooldown_completed` fired **repeatedly** — once per board visit after expiry, and once
  spuriously before any accusation, because a fresh ticker started with `finished = false` and a
  case with no cooldown trivially satisfies `left <= 0`. Now armed-state and a per-case "already
  announced" flag bound it to exactly one emission per cooldown.

**No retention claim is made.** Seven events are emitted; whether they correlate with retention is
a question for real traffic, not for this report.

---

## 9. Test results

Exact counts, all run just now:

| Suite | Result |
|---|---|
| `scripts/check-cases.py` (data invariants) | **342 passed, 0 failed** |
| `scripts/play-tests/gameplay.py` | 47 passed, 0 failed |
| `scripts/play-tests/mobile.py` | 124 passed, 0 failed |
| `scripts/play-tests/experience.py` | 50 passed, 0 failed |
| `scripts/play-tests/campaign.py` | 152 passed, 0 failed |
| `scripts/play-tests/rotation.py` | RESULT: PASS |
| `scripts/play-tests/deduction.py` | 32 passed, 0 failed |
| `scripts/play-tests/wrongverdict.py` (this phase) | 59 passed, 0 failed |
| **`scripts/play-tests/run.sh` total** | **exit 0 — 464 browser checks across 7 suites, 0 failed** |

Site gates, re-run after the asset changes:
`verify:allowlist` ✔ `verify:titles` ✔ `verify:dockets` ✔ `check:links` ✔ `check:brand` ✔
`check:ai` ✔ `check:play` ✔ `validate:contrast` ✔ `check:adsense` ✔ `site-quality` ok ✔

**The clock is deterministic.** `window.BRYMECase._clock` exposes `advance`, `reset`,
`setCooldown`, `cooldownLeft`, `until`. `now()` is `Date.now() + clockSkew`; nothing in the game
touches the seam. Bounds are relative (`115000 ≤ left ≤ 120000`) because real milliseconds keep
ticking underneath the simulated ones. **The suite never waits two real minutes** — the entire
59-check wrong-verdict suite runs in 61 s of wall clock, and the whole six-suite run in about 6¼ minutes.

**Every new check was proved to fail when the bug is re-introduced.** Re-injecting the
duplicate-completion bug turns 20c red (`4` completions); deleting the view event turns 20/20b red;
the `whyNot` leak rule was proved by injecting a leak and an invented witness "Hollis"
(329/3 FAIL), then restored (342/0).

---

## 10. Data work done under this brief

- **Eleanor rewritten** to clear her on means rather than on a fabricated alibi (see §2).
- **Case 003 `whyNot[tunde]` no longer names the culprit** — a real leak, caught by the new rule.
- **Case 003 `d072` made self-consistent.** It said Bimpe "sold the last ticket before the gap and
  left on the nine-fifty crossing", which (a) contradicted her own statement ("I sold nothing - I
  was a passenger, not the clerk") and (b) put her on a nine-fifty boat when her profile and
  statement say nine fifty-five. Now: *"Bimpe Osei left on that same nine fifty-five crossing, the
  last ticket sold before the gap"*. The matching line in `solution.reasoning` was fixed the same
  way. **No evidence, answer, culprit or difficulty changed** — this removed an internal
  contradiction only.

**Suspects whose explanation leans on something other than a clean alibi** (i.e. the interesting
cases, and the ones the brief's "do not give everyone a perfect alibi" rule exists for):

| Case | Suspect | Basis for rejection |
|---|---|---|
| 001 | Eleanor Blackwood | **No alibi at all.** Cleared on means — she cannot have carried the second glass. |
| 001 | James Okoro | A real alibi (examined a living man at 20:30), and a real motive he is hiding. |
| 001 | Sarah Vane | An absence of means: her chemistry stock is sealed and logged. |
| 002 | Pemberton | Absence of means: the key register says he never had a key. |
| 003 | Tunde | Documented elsewhere: his own deck log proves the bicycle never crossed. |
| 003 | Grace | Documented elsewhere: at prayer meeting; works the morning till across the water. |

---

## 11. Known limitations

1. **The ad does not fill here** (§7). Correctly hidden rather than shown empty. A product
   decision is available: show the labelled band anyway.
2. **`localStorage` can be cleared** — the cooldown is a game rule, not enforcement.
3. **The cooldown is not synchronised across tabs** mid-countdown. A second tab reads the same
   expiry on load and the ticker is per-tab; two open tabs will both unlock at the same moment
   because both recompute from the clock, but neither pushes a UI update to the other.
4. **Site-wide no-fill is unchanged, by decision.** Other pages (`/` included) still leave a
   labelled empty band when the network does not fill, because their CSS does not carry the rule.
   Per the owner decision of 2026-12-12 this stays as it is for this phase. The scoped rule is
   `.cd-body [data-adband]:has(.adband-slot[data-ad-empty])`; it is already written and would cover
   the whole site if un-scoped, whenever that is authorised.
5. **`reviewedAt` bumped to 2026-12-12.** The sandbox clock has drifted past the tree's date of
   record and `verify:allowlist` rejects the build without it. This is the same re-pin done in
   earlier phases and touches one field.
6. **The proper-noun leak check is a word-list heuristic.** It compares capitalised tokens against
   the case corpus and skips sentence openers. It catches inventions like "Hollis"; it would not
   catch a fabricated fact that reuses only words already in the case. The real defence is that
   explanations are authored per suspect and reviewed, not generated.
7. **Screenshots are of a 390 px and a 320 px viewport**, not a device farm. No Safari or Firefox
   run was done; horizontal overflow and control sizes are asserted in Chromium only.
8. **`ux_walkthrough.py` is pre-existing untracked test work, not mine.** Left untouched.
9. **Nothing is committed.** 641 dirty paths outside my own changes remain exactly as they were
   (13 files are mine; the rest is pre-existing writers and build churn).

---

## 12. Screenshots

| File | What it shows |
|---|---|
| `reports/phase4/01-verdict-with-confirm-ready.png` | The verdict screen, a suspect chosen, submit live |
| `reports/phase4/02-confirm-sheet.png` | The `FINAL ACCUSATION` confirmation step |
| `reports/phase4/03-wrong-screen.png` | **The wrong-verdict screen**, ad correctly hidden (no fill here) |
| `reports/phase4/04-board-in-cooldown.png` | **The board during a cooldown** — all cards intact, `ACCUSATION LOCKED · 01:50` |
| `reports/phase4/05-board-locked-cta.png` | Close-up of the locked call to action |
| `reports/phase4/06-board-unlocked.png` | The same board after expiry, auto-unlocked, no refresh |
| `reports/phase4/07-verdict-locked.png` | The verdict screen while locked — `LOCKED · 01:58` |
| `reports/phase4/08-wrong-320px.png` | The wrong screen at 320 px, no overflow |
| `reports/phase4/09-ad-layout-fixture.png` | **Ad placement, using a clearly-labelled dummy creative** — proves the slot, the gap and the label without pretending the network was served |

---

## 13. What is NOT claimed

- Not claimed: that the cooldown improves retention, completion, or revenue.
- Not claimed: that the ad is currently serving on this screen — it is not filling (§7).
- Not claimed: that AdSense is viable; still impossible under the current config.
- Not claimed: cross-browser or device testing beyond Chromium at 320/360/390 px.
- Not claimed: that the site-wide empty-band issue on other pages is fixed. It is documented, not
  touched.

---

## 14. Final verification, run after the sign-off consolidations

Two pieces of the loader were merged into one before this run, because the working tree had
carried two half-finished attempts at the same idea: a duplicated comment block, and a
MutationObserver still using the earlier "count the elements" heuristic while the poll used the
later one. They never contradicted each other in practice, but two definitions of "a creative
arrived" is a latent bug, not a style issue. There is now **one** predicate (`creativeArrived()`)
and **one** reveal path (`reveal()`), used by both the observer and the poll.

### Exact test results (final run)

| Suite | Exact result |
|---|---|
| `scripts/play-tests/gameplay.py` | **47 passed, 0 failed** |
| `scripts/play-tests/mobile.py` | **124 passed, 0 failed** |
| `scripts/play-tests/experience.py` | **50 passed, 0 failed** |
| `scripts/play-tests/campaign.py` | **152 passed, 0 failed** |
| `scripts/play-tests/rotation.py` | **RESULT: PASS** (reports pass/fail, not a count) |
| `scripts/play-tests/deduction.py` | **32 passed, 0 failed** |
| `scripts/play-tests/wrongverdict.py` | **59 passed, 0 failed** |
| `scripts/play-tests/run.sh` | **exit 0 — RESULT: PASS** |
| `scripts/check-cases.py` | **342 passed, 0 failed** |

47 + 124 + 50 + 152 + 32 + 59 = **464 browser checks in 7 suites, 0 failed**.
An earlier draft of this section claimed the total was 340 and that 464 had double-counted the
campaign suite. That was wrong — I had mistakenly listed `detective.py`/`campaign.py` in place of
`gameplay.py`/`mobile.py`, then "corrected" the total against the wrong list. The 464 figure is the
correct one. Both numbers are recorded here so the mistake is visible rather than quietly edited
out.

### Site gates (final run)

`verify:allowlist` PASS · `verify:titles` PASS · `verify:dockets` PASS · `check:links` PASS ·
`check:brand` PASS · `check:ai` PASS · `check:play` PASS · `validate:contrast` PASS ·
`check:adsense` PASS · `validate-site-quality` `ok: true`.

### The four decisions, verified rather than asserted

| Decision | How it was verified |
|---|---|
| Keep the band hidden on no-fill; show it on fill | No-fill: `data-ad-empty` set, `display:none`, height **0 px**, at t+1.6 s and still at t+11 s. Fill at ~1 s: `display:block`, height **291 px**, slot **300 px**. Fill at ~4 s (after the first poll): also revealed, 291 px. |
| Keep the fix scoped to `.cd-body` | Three band rules exist, all scoped: `.cd-body.is-playing[data-screen="wrong"] .cd-ad…:has([data-ad-empty])`, `.cd-ad:has([data-ad-empty])`, `.cd-body [data-adband]:has(.adband-slot[data-ad-empty])`. No unscoped `[data-adband]` rule. Homepage band behaviour checked before and after: unchanged. |
| Accept `reviewedAt: 2026-12-12` | `content/index-allowlist.json` reads `2026-12-12`; `verify:allowlist` PASS. |
| Leave the 641 unrelated dirty paths untouched | `git status --porcelain` = **654** paths: **13 mine, 641 not mine**. None of the 641 has been modified in the last 30 minutes. No `git add`, no `git stash`, no `git checkout`, no reset at any point. |

### Ad state at the end of this run

Per-screen band visibility: welcome `[]`, lobby `[]`, case opening `[]`, suspects `[]`, puzzle `[]`,
verdict `[]`, **wrong screen `[]`** (permitted, currently unfilled → correctly hidden), board `[]`.

No duplicate units: page load = 1 request / 3 iframes; wrong screen = **+1** request only;
`cd-ad` iframes = 1; all slots `[1, 1, 0]`; `rescan()` called twice, still idempotent.

### Screenshots (all regenerated against the final code)

`reports/phase4/01-verdict-with-confirm-ready.png` · `02-confirm-sheet.png` ·
`03-wrong-screen.png` (ad correctly absent — no fill here) · `04-board-in-cooldown.png` ·
`05-board-locked-cta.png` · `06-board-unlocked.png` · `07-verdict-locked.png` ·
`08-wrong-320px.png` · `09-ad-layout-fixture.png` (dummy creative, clearly labelled, to prove
placement and the 26 px clearance without pretending the network filled).

### Status

**Pushed and deployed to production.**

- Commit: **`1309260`** — `feat: add evidence-based wrong verdicts and accusation cooldown`
- Parent: `9162693` (`origin/main` is still `9162693`; the branch is 1 ahead, 0 behind)
- Files: **13**, all modified except `scripts/play-tests/wrongverdict.py` (added)
- Working tree after the commit: **641 dirty paths**, versus 654 before. The 13 that left the dirty
  set are exactly the 13 committed; no other path was added, removed or altered. Zero overlap
  between the committed set and the remaining dirty set.
- No hooks were active during the commit, and the committed blobs are byte-identical to the tested
  working tree, so the commit is exactly the state that passed §14's run.

---

## 15. Push and production deployment

**Push.** `git push origin 13092601493821c017a9c9cfa9ad0e49b266489e:refs/heads/main` → `9162693..1309260`.
Exact refspec, so only the existing commit moved; no new commit was created, and nothing was
staged, stashed, reset or cleaned. Working tree stayed at **641** dirty paths before and after,
staged stayed at **0**, and `reports/` was not included.

`origin/main` now points at `1309260` and is identical to local HEAD (0 ahead, 0 behind).

**Deployment.** Render, `autoDeploy: true` on push to main. `gh` is not installed here, so the
deployment was confirmed by watching what production actually serves, not by trusting a dashboard:

| Time (UTC) | Live `assets/play-case.js` |
|---|---|
| 19:56:34 | 84,223 bytes — pre-Phase-Four code (still had `cd-stamp`, no view event) |
| 19:57:34 | **104,906 bytes — new code, byte-identical to the commit** |

All three assets verified live and identical to the committed blobs (`md5 e168def6…` for
`play-case.js`; `play-case.css` and `adsterra-loader.js` also match).

**Production playthrough as a player** (`https://thebryme.com/play/word-detective/`, Chromium,
390×844), case 001 solved and Eleanor wrongly accused:

- Confirmation sheet appears ✔
- Screen becomes `wrong` ✔
- `ACCUSATION REJECTED` present ✔
- `RETURN TO INVESTIGATION` present ✔
- Countdown reading `01:57` ✔
- Returning lands on `board` with `ACCUSATION LOCKED · 01:56` ✔
- No console or page errors ✔
- Ad band correctly absent (Adsterra returns no fill) ✔

Screenshot: `reports/phase4/10-PRODUCTION-wrong-screen.png`.

One console warning seen once during the run — `Permissions policy violation: unload is not allowed
in this document` — comes from the response's `Permissions-Policy` header rejecting a third-party
`unload` listener. It appears in neither of my files (0 occurrences in each) and did not reproduce
on a plain page load or on the final run.
