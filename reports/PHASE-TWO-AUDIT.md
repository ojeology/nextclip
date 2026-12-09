# Phase Two Audit — what exists before anything changes

Recorded before editing, per §1 of the brief. Every claim below was checked
against the code in this session, not remembered.

---

## 1. The screen state machine

`assets/play-case.js` (1,191 lines). One `show(which)` function, one screen
variable, eight screens, each built by a function that returns a DOM node:

```
gate → lobby → brief → puzzle → board → verdict → close → archive
```

- `show()` clears `#cd-app`, builds one node, appends it, sets
  `data-screen`, toggles `body.is-playing`, focuses the root.
- Because the root is destroyed on every transition, **no listener can survive
  a screen change**. This is a real strength: it is why the engine can be
  re-mounted five times without leaking handlers.
- `body.is-playing` is what hides the ad bands on play surfaces. Any new screen
  that shows evidence must be added to that predicate.

**Where new scenes fit:** the machine is a flat if/else chain. Adding
`welcome`, `caseopen`, `suspects` and `profile` screens is additive — no
existing branch changes. This is the "extend, do not rebuild" surface.

## 2. How the five puzzles produce evidence

- `attachPuzzle()` sets `window.BRYMECaseCtx` with `levelId`, `caseId`,
  `stage`, and a `solved()` callback.
- It then **imports a fresh copy of `#cd-stage-template`** and runs the real
  `play-detective.js` engine against it. A fresh engine per stage, deliberately:
  the engine is an IIFE that resolves its nodes once at load.
- On solve, `onStageSolved(levelId, answer)` pushes the evidence id, advances
  `rec.stage`, fires `evidence_discovered`, and calls `stampEvidence()`.
- `stampEvidence()` is already the "EVIDENCE RECOVERED" moment — a veil, a
  card, the word, the label, the detail. **The brief's §6 evidence reveal
  already exists.** It needs atmosphere, not replacement.

So: puzzles → evidence is already correct and must not be touched.

## 3. Sound

`assets/play-sound.js`, 25 KB, a WebAudio **synthesiser**. There are
**zero audio files in the repository** — the entire soundscape is oscillators
and noise buffers. 14 voices exist:

```
tap correct bonus combo wrong deselect tick hurry unlock level daily achievement xp record ui
```

- `play(name)` returns early if `pref.sound` is false, and if the context has
  not been unlocked by a gesture it tries once and then **stays silent rather
  than throwing**. Audio cannot break gameplay.
- Preference persists in `bryme.sound.v1`. The code comment is explicit that
  an "off" is never overridden.
- `play-music.js` is a separate harmony engine with themes; `detective` is
  already a theme, auto-detected from the path.
- `haptic()` exists.

**Consequence for §2:** the sound gate can be built on a system that already
respects autoplay and remembers preference. It must **not** re-ask a returning
player — `BRYMESound.prefs()` exposes the stored choice.

## 4. Narration — the one genuine problem

The brief asks for a professional narrator saying "Welcome, Detective."

**There is no audio binary in this repo and no TTS.** Two routes exist:

| Route | What it means | Cost |
|---|---|---|
| Pre-rendered voice files | A recorded/generated performance, committed as `.oh` | Needs a voice actor or a TTS service; adds binary weight; I cannot hear or judge the result |
| `speechSynthesis` (browser) | Free, no dependency, no bytes | The voice is whatever the device ships. On a phone that is often a child-sounding or robotic system voice — **exactly what the brief says to avoid** |

I can generate a spoken take with this environment's speech tool. It is a
synthesised performance, not a hired actor; it is a defensible "mature and
composed" read but it is not a studio VO. `ffmpeg` is not installed, so raw
`.wav` is what I can verify as usable; any compression step would be unverified.

**Recommendation:** build the narration so the *file* is optional. Ship the
gate, captions and timings now; let the voice file slot in when you have one
you are happy with. The game must never depend on it (§2: "Do not make
narration necessary to understand the game").

## 5. Hints — the brief and the code currently disagree

This is the most important finding of the audit.

The brief (§9) describes: **three normal hints**, then a two-minute cooldown,
then progressive letter reveals.

What the code actually does (`play-detective.js`):

- Clue budget: `START_CLUES = (LEVEL_MODE && tier !== 'Beginner') ? 2 : 3`.
  Beginner levels open with **all three** clues already visible. Every other
  tier opens with two.
- One further clue is purchasable with the "Next clue (−15)" button, costing
  15 **score** points.
- There are **three clues per level, total**. There is no fourth hint, no
  cooldown, and no letter reveal anywhere.
- `MAX_ATTEMPTS` is 3 in level mode.

So "three normal hints" that are then exhausted maps onto "three clues", of
which a beginner already has all three on screen. A progressive letter reveal
after them is a genuinely new mechanic, and it must live **inside the case
stage only** — `play-detective.js` is shared with the standalone campaign and
the daily, both of which must not change.

**Where it can live:** `play-case.js` already owns the stage host and can
overlay assistance on the puzzle screen without touching the engine, *if* the
engine exposes enough state to know the answer length and the letters already
typed. It exposes `BRYME_PLAY_DATA` (the level bank) and
`window.BRYMECaseCtx.levelId`, so the answer is reachable. The reveal must not
write into the engine's answer field, or it would trivially auto-solve.

## 6. Images

The only image in `assets/` is `biro-sheet.webp` (89 KB), the mascot sprite.
`build-play.py` has a documented `stage_assets()` mechanism that copies named
assets into `public/assets/` and **requires explicit names** — an unlisted
asset silently will not ship. Any new image must be added there.

Generated images must be optimised for mobile; Pillow 13 is available.

## 7. What must not be touched (verified present)

- 250 levels in `content/play/detective-levels.json` — untouched, and the case
  validator proves the 15 case puzzles resolve into it.
- `play-detective.js` is shared by: the standalone campaign
  (`/play/word-detective/?level=1`), the daily, and now the case stage. Changing
  it risks all three.
- Ad bands, zone IDs, `ads.txt`: `body.is-playing` is the only lever used so
  far and it only hides bands.
- Reduced motion: a `prefers-reduced-motion` block exists in `play-case.css`.

## 8. Screen inventory and what the brief asks for

| Brief § | Screen | Exists? |
|---|---|---|
| 2 | Sound gate / welcome | **No** — `gate` goes straight in |
| 3 | Agency lobby | Yes — `lobby` |
| 4 | Case opening scene | Partly — `brief` is text, no scene |
| 5 | Five suspects introduced | **No** — names in a list only, no portraits, no tap-to-inspect |
| 6 | Five puzzles → evidence | Yes — correct already, needs atmosphere |
| 7 | Investigation room | Partly — `board` shows cards, cannot open a card, cannot revisit suspects |
| 8 | Final accusation | Yes — `verdict` works; wrong verdict is handled correctly |
| 9 | Cooldown hints | **No** |
| 10 | Cinematic audio | Partly — 14 voices available, barely used (4 call sites) |

## 9. The plan that follows from this

Additive only. In `play-case.js`:

1. `welcome` — sound gate, before everything. Remembers; never re-asks.
2. `caseopen` — the cinematic case statement for 001.
3. `suspects` — five portrait cards, tap to inspect.
4. `profile` — one suspect in full, reachable from board and verdict.
5. `board` — cards become tappable; a suspect strip underneath.
6. Hints — case-stage-only assistance with cooldown and letter reveal.
7. Narration — optional file + captions + timings, degrading to silence.

Nothing in `play-detective.js`, `cases.json`'s solution, the ad config or the
other games.
