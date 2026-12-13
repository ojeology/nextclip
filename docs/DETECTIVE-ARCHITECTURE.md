# Detective — architecture

One page, one entrance, and one rule that keeps it maintainable: **mechanics
know nothing about the story, and the story knows nothing about the mechanics.**

## The seam

```
              story (data)                 mechanics (engines)
        data/cases/case-001.json      mechanics/vocab-clash.js
                   │                  mechanics/word-connect.js
                   │                  mechanics/word-detective.js
                   ▼                              ▲
        engine/gate.js ── mountGate({type, config}) ──┘
              returns {passed, score, details}
```

`mountGate()` is the only thing that talks to a mechanic. A mechanic is handed a
config object and a container, and returns a verdict. It never reads the case, it
never knows a suspect's name, and it never writes to the store. The story never
reaches inside a mechanic to inspect its score, its question list or its DOM — it
receives `{passed, score, details}` and acts on that.

This is why *not one line* of the story changes if Vocabulary Clash is replaced
next year, and why a second case needs no engine work at all.

## Files

```
assets/detective/
  engine/
    state.js        the single store, persistence, the anti-bypass guard
    voiceover.js    speech synthesis narration + caption fallback
    gate.js         gate controller; the mechanics' only caller
    interview.js    dialogue, statement capture, round filtering
    notebook.js     statement archive, timeline, contradictions
    lab.js          builds a word pool from collected statements
    compare.js      classification, conflict rules, shortlist
    accuse.js       final accusation and resolution
    analytics.js    funnel events (consent-gated)
  mechanics/
    vocab-clash.js  ported engine, story-agnostic
    word-connect.js ported engine, story-agnostic
    word-detective.js ported timed engine, story-agnostic
  data/
    vocab-bank.json
    connect-sets.json
    cases/case-001.json
```

The route is `/play/detective/`, built by `scripts/build-play.py` like every
other play page. Nothing in this tree is written into `public/` by hand.

## The store

One key: `bryme-detective-case-001`. One object. `state.js` is the only module
that reads or writes it.

Storage is treated as hostile — every read and write is wrapped, and the game
continues in memory when storage is unavailable. A player in private mode can
finish the case; they simply lose it on refresh. That is the correct trade: a
lost save is a nuisance, a crashed screen is a lost player.

**Statements are append-only.** `saveStatement()` refuses an id it has already
seen and returns `false`. A second interview adds records; it cannot edit the
first. The refusal is deliberate rather than a silent merge, because a merge
would destroy the earlier record with nothing in the log to show it happened.

## The guard

`canEnter(screen, opts)` answers one question for every screen before it
renders. It is the only place the rules live — Phase Six had them spread across
two files, and the ordering rule that mattered was missing from one of them.

The rules, in the order a player meets them:

| Screen | Allowed when |
|---|---|
| `landing` | always |
| `suspects` | `introSeen` |
| `gate` | the suspect is in `suspectsActive` |
| `interview` | an unlock matches **both** this suspect and this round; round 2 also needs a comparison |
| `notebook` | `introSeen` (read-only, so it never blocks) |
| `lab` | at least one statement from the relevant round; round 2 also needs a comparison |
| `compare` | `labPassed[round]` and at least two statements |
| `second` | a comparison and a shortlist exist |
| `accuse` | the round-2 lab passed and a comparison exists |

Entering the interview room **consumes** the unlock. Leaving and returning
requires a new gate. This is what makes a gate mean something rather than being
a screen the player passes once and can re-enter forever.

`tests/detective-state.js` tries every illegal jump: passing someone else's
gate, jumping a round, reaching the accusation with nothing collected, and
hand-editing state. All 36 checks pass.

## What is reused, and what that costs

The three mechanics are **ported**, not rewritten: their question banks, word
sets, timers and scoring are the existing ones. What changes is the entry point —
each becomes a module that mounts into a supplied container and returns a
verdict, instead of an IIFE that hunts for `#pl-clash` on page load.

That port is Step 6. It is the largest single change in the rebuild, because it
also removes the page-load seam: today a gate is opened by navigating to
`/play/vocabulary-clash/?gate=…` and reading a verdict back out of storage. After
the port the gate opens where the player already is.
