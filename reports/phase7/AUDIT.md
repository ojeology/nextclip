# Audit — rebuilding BRYME Games as one product

**Read before any large change, as §8.1 requires.** Nothing has been built yet.
Every claim below was verified by reading the repo or driving the live site; the
evidence is named each time.

---

## 0. The one thing to decide before anything else

You and I have already built most of this product once, and **this brief
contradicts what we shipped last week in four specific ways.** Not in spirit —
in mechanism. I am not going to quietly rebuild over it, and I am not going to
quietly keep it either.

| | What I shipped (Phase Six, live now) | What this brief asks for |
|---|---|---|
| Where gates run | Clash on its **own page**, player returns with a verdict | **Inline, on the spot.** "No redirect, no 'go play something and come back.'" |
| What guards a gate | Clash only — and **every** interview needs a fresh 10-question round | **Clash for some suspects, Word Connect for others** |
| Case 001 cast | Otto (convicted), Eleanor (widow), David (butler), Sarah, James, Thomas, Marcus (victim) | **wife, butler, Sarah, his son, his daughter** |
| The three games | All three stay as public play pages | **Retired as separate products**; old URLs 301 |

The third row is the expensive one. Last week you told me to rewrite Case 001 in
place, and I did: the Arthur Blackwood murder became the Otto Blackwood
attempted murder, with a new cast, a new solution, and two portraits I generated
to match the existing art. **This brief asks for a different cast again** — a son
and a daughter instead of James Okoro and Thomas Bell — which changes the
solution, because the culprit has to be one of the five.

That is real work to redo, and I want to be asked before doing it twice.

The fourth row is also bigger than it sounds: retiring `/play/vocabulary-clash/`
and `/play/word-connect/` means 250 Word Connect levels, 250 Word Detective
levels and 498 Clash questions move inside a case, and three URLs a lot of people
have bookmarked stop being games. That is your call, not mine.

---

## 1. What exists

Verified by `ls`, `grep` and reading the files. Sizes are lines, not bytes.

| Thing | Where | State |
|---|---|---|
| Case engine (puzzles → evidence → verdict) | `assets/play-case.js` (2,781 lines) | **Strong.** Five puzzle stages, evidence board, archive, save validation, 2-minute accusation cooldown, wrong-verdict screen. Its own test suite: `deduction.py` 32 checks, `wrongverdict.py` 59. |
| Investigation layer (interviews, statements, notebook, comparison, accusation) | `assets/play-investigation.js` (1,684 lines) | **New, mine, working.** `bryme.investigation.v1`. Validator: `check-investigation.py`. |
| Vocabulary Clash | `assets/play-clash.js` (1,150 lines) | **Strong engine, page-bound.** Draws a fresh 10 from tier pools with per-attempt salt; 8/10 mark; retry avoidance; answer-position shuffle that is actually uniform. **498 unique questions** after dedupe (746 cross-file duplicates already sit in the bank). |
| Word Connect | `assets/play-wordconnect.js` (1,150 lines) | **Strong engine, page-bound.** 250 levels, 3–11 required words, 0–3 hints, no timer. Bonus words computed from the dictionary rather than shipped. |
| Word Detective (timed guessing) | `assets/play-detective.js` (1,030 lines) | **Strong engine.** 250 campaign levels + 480-question daily pool. Already has an embedding path — `window.BRYMECaseCtx` — used by the case engine since Phase Two. |
| Case content | `content/play/cases.json` | 3 cases. Case 001 is the Otto investigation; 002 (Aurelia Diamond) and 003 (Peter Nwosu) still Phase Two. |
| Investigation content | `content/play/investigations.json` | 1 case, 30 statements, 6 contradictions (one a deliberate consistent-pair trap), 2 lab checkpoints, 4 accusation questions. |
| Portraits & scene art | `assets/case/*.jpg` | 17 portraits, 3 cinematic stills. Two (Otto, Marcus) generated last week to match. |
| Ads | `inject-ads.py`, `site.config.json`, `docs/ADS.md` | Adsterra native + display + Social Bar, AdSense verify, `ads.txt`, consent loader. **Not touched by me, and the brief says keep all of it.** |
| Redirects | `render.yaml` (764 rules) | Live scheme. `/play/` has **no** redirects today. |
| Gates | `npm test` chain | 12 suites. All green now: 469 play checks + validators. |

---

## 2. What clashes — including a defect I introduced

### 2a. Two entrances on one page (my regression — FIXED, see below)

The case engine and my investigation layer both mounted on
`/play/word-detective/` and neither stood down. Measured on the live site just
now:

```
investigation layer height : 2649px
case engine top            : 2651px   (immediately below)
"QUESTION THIS PERSON" × 6, "ENABLE SOUND", the case lobby underneath
```

A player lands on an agency hub, then 2,600px later finds a second, different
agency with its own welcome and sound gate. `deduction.py` only passes because it
clicks past the first layer by accident. **This is the bug the brief is really
describing when it says the games "overlap and clash."**

**Fixed before this audit was sent to you (commit `9dc22f2`).** There is now one
entrance per mode, and four modes: the bare URL is the investigation, `?classic=1`
is the case engine at its old address, `?level=N` is the bare level as bookmarks
already used it, and `?daily=1` is the daily. The case engine is stood down on the
bare route with the same mount override the level and daily modes already used, so
none of its own code changed and every existing save still loads. Nothing
redirects. Four test suites that drive the case engine now open `?classic=1`, and
`tests/phase7-entrances.js` guards all four modes. 487 checks pass.

You should know the shape of this mistake, because it is the one most likely to
recur in Phase Seven: I added a layer on top of a page without checking what was
already on it, and no test caught it, because every test loaded the page and
immediately started clicking. The entrance suite exists now so that a second
tenant on one address fails loudly.

### 2b. Nothing can mount inline today

Both Clash and Connect are page-level IIFEs: `var mount = document.getElementById('pl-clash')`
/ `('pl-connect')`, run once at load. Neither exposes a mount API.

Word Detective is the exception and shows the way: the case engine already drives
it five times per case by setting `window.BRYMECaseCtx`, swapping in fresh
markup, and re-injecting the script. **That is the proven pattern in this repo**,
and last week I extended its node lookups to be stage-scoped so two copies cannot
collide. Clash and Connect need the same treatment.

### 2c. Voiceover: the audio works, the words don't

The brief says voiceover is not working. I instrumented every `Audio` the page
creates and played the live URL:

```
new Audio('/assets/case/vo-welcome.mp3')
  → play() → playing → pause → ended        (no error)
  durations: vo-welcome 4.73s, vo-case 21.71s, vo-solved 3.67s, all HTTP 206
```

So the *mechanism* is sound — tap to enable, mute control, caption fallback,
autoplay policy respected. **The failure is content:** every clip was recorded
from the **pre-Phase-Six** script, which I deleted. The audio narrates a case
that no longer exists:

> "Arthur Blackwood, a wealthy businessman, has been found dead in his private
> study… Five people had access to him."

A player today hears about a dead man while looking at a screen about a man in
prison. Fixing this means **re-recording**, not re-engineering. I can write and
synthesise new narration, but if the current voice is a human recording, mine
will not match it, and that is a decision for you.

Two smaller faults: the sound gate stays silent until tapped (correct, but there
is no visible "why is there no sound" hint), and on the Otto screen the welcome
sits behind the investigation layer, so the first-time-experience is unreachable.

### 2d. Question bank is far below the brief's target

498 unique questions, not 1,000–5,000. The engine draws fresh rounds either way;
this is content work, and the brief forbids obscure-word and adjective-definition
questions, so it is *writing*, not generation.

### 2e. Cast conflict

Covered in §0. `cases.json` and `investigations.json` must change in lockstep —
`check-investigation.py` enforces that they agree about names, portraits and
culprit, so I cannot change one without the other.

---

## 3. What I propose to keep, reuse and delete

**Keep, untouched:** all ad code and placement rules; `play-core.js`;
`play-sound.js` / `play-music.js` / `play-feel.js`; the build pipeline;
`render.yaml` mechanism; every gate.

**Reuse the engines — none of the three is rewritten.** Instead they gain a mount
API modelled on `BRYMECaseCtx`:

```js
BRYMEClash.mount(root, { level, onPass, onFail })
BRYMEConnect.mount(root, { level, onPass, onFail })
BRYMEDetective.start(root, { levelId, onSolve, onFail })   // exists, needs exposing
```

Each returns one clean pass/fail. **The engines learn nothing about the story;
the story learns nothing about the engines** — which is the brief's own
requirement and also the only way this stays maintainable.

**Delete / retire:** the three standalone landing pages become redirects; the
Games hub stops presenting three products and presents one.

**Not deleted:** the 250 Connect levels and 250 Detective levels. They become the
pool the gates and the lab draw from. Nothing a player has unlocked is lost.

---

## 4. Word Connect pass rule — proposed, per §3

Read from the engine: untimed, `found.length === level.answers.length` completes,
bonus words are extra, hints cost score.

**Proposal: find all required words. No timer, unlimited guesses, hints allowed
but recorded.** With 9–11 required words on Advanced and above, that is a real
few minutes of work — enough to feel like a gate, and it cannot fail by
unfairness because there is no clock and no penalty. Bonus words pay XP and
change nothing about passing.

Reasoning: the brief wants difficulty from *reasoning and evidence*, not obscure
vocabulary. Word Connect's difficulty is already in spelling and search, and
adding a timer would import the exact arbitrary-failure mode the brief warns
against. If you want gates to bite harder, the lever should be **level tier by
suspect** (a hostile suspect gets a 10-word Expert ring), not a clock.

---

## 5. What I need from you

I can start on the inline gate work immediately — that is unambiguously right and
fixes a live defect. The rest needs four answers.

1. **Inline gates, or keep the page-load seam?** The brief says inline. I agree
   it is better. Confirm I should rebuild the gate path (it retires a working,
   tested mechanism).
2. **Case 001: full recast to son/daughter, or keep the Phase Six cast?** The
   brief's five are wife, butler, Sarah, son, daughter. Recasting means new
   portraits, a new solution and a rewritten `cases.json` — the second rewrite of
   this case in two weeks.
3. **Retire the three play pages?** Specifically: is it acceptable for
   `/play/vocabulary-clash/`, `/play/word-connect/` and `/play/word-detective/`
   to stop being playable games and become redirects into the case? 250 levels
   stop being something you can grind in order.
4. **Voiceover: re-synthesise, or hold for a human recording?** The current clips
   are stale but the voice may be yours or a hired one. I can produce new audio
   in a synthetic voice today; I cannot clone a human one.

Since writing the four questions I have done the one piece that needed no
decision: §2a, the double entrance, is fixed and committed (`9dc22f2`, 487 checks
green). It is worth saying plainly that fixing it also **answers question 1 in
practice for the case engine** — the case engine now sits behind `?classic=1`
rather than under the hub — but the *gate* path (Clash and Connect loading as a
page versus mounting inline) is still exactly as you left it, and that is what
question 1 is really asking.

Next, while you decide: the inline gate prototype behind a flag, so nothing live
changes until you have chosen.

---

## 6. Order of work, once decided

Unchanged from the brief's §8, with the audit inserted as step 0:

0. Audit (this document) · 1. Fix double entrance · 2. Inline gate engine + Clash ·
3. Connect gate · 4. Landing/intro with correct voiceover · 5. Interviews and
statements · 6. Notebook · 7. Laboratory · 8. Comparison · 9. Second interviews ·
10. Accusation · 11. Retire routes, run gates, full mobile journey.

Note that 5–10 largely exist and work (Phase Six). If you keep the Phase Six cast
and flow, that half of the brief is a wiring job: moving the gates inline and
retiring the pages, not rebuilding the investigation.
