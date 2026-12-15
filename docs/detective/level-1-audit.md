# Level 1 inspection and safe implementation plan

Status: five-level Blackwood implementation in local testing; not yet verified live.

## Corrected product structure

Blackwood Levels 1–5 are five consecutive chapters of **one investigation into Otto Blackwood**, not five separate cases. The current scope is all five playable levels: Level 1 ends with the unresolved butler accusation, the investigation continues through Levels 2–4, and Level 5 provides the conclusion. Do not reveal the conclusion in Level 1. The Lagos Star and The Broadcast Switch are already published **separate cases**, not Blackwood Levels 2 and 3. Their routes and player saves must be preserved.

## Current product

- Entry `/play/detective/` is one shell and hash router; case data is `assets/detective/data/cases/case-001.json`, emitted into `public/play/detective/case-001.json` by `scripts/build-play.py`.
- The five actual witness IDs are `wife`, `butler`, `sarah`, `son`, `daughter`; Otto is separately introduced. New content must preserve those IDs and their portraits. Old introductions identify the wife as mother of both children and say the marriage was 19 years; the requested two-year marriage began during Otto’s six-year imprisonment and requires explicit stepfamily continuity, without changing old saved testimony.
- Existing sequence: landing → Otto conviction scene → five introductions → first interviews → vocabulary trial → first evidence comparison → three follow-up interviews → second comparison → final accusation → narrated, illustrated solution. It is a completed mystery, not an unresolved episode. Some copy already reveals the solution.
- `engine/state.js` uses `bryme-detective-case-001` and append-only statement IDs. The current milestone `bryme-detective-case-001-completed-v1` unlocks the independent Lagos Star. The existing case map currently calls that independent case Level 2 and The Broadcast Switch Level 3, which conflicts with the corrected Blackwood level structure. A new cliffhanger completion cannot be faked as a correct accusation.
- `engine/interview.js`, `engine/board.js` / `evidence.js`, `engine/voiceover.js`, `engine/meet.js`, `engine/otto.js`, `engine/gate.js` and the shell own the existing experience. They must not be replaced by a second, parallel gameplay engine.
- The first-interview vocabulary bank `assets/detective/data/general-vocab.json` holds **395** multiple-choice questions: 151 logic, 79 synonyms, 79 antonyms, 70 meanings, 16 case. Its game currently draws two of each kind in ten; passing is 8/10. `bryme-detective-clash-recent-v1` remembers 200 question IDs on the device. The same bank and `mechanics/vocab-clash.js` are used by Cases 2 and 3: modifications to either would change other episodes.
- Word Connect has **250 sets** in `public/play/detective/connect-sets.json`; it is a separate mechanic and should remain unchanged. Standalone puzzle banks exist under `content/play/`, but their contents are not additional Level 1 Clash questions.

## Migration and non-destructive implementation

1. Preserve the current case file and legacy branch intact for existing saves. Introduce a separately versioned Level 1 case file and new-story marker for new/replayed cases. Read and merge old fields without erasing notes, evidence or progress; never reinterpret an old statement ID using new dialogue.
2. Add an explicit Blackwood Level 1 completion field and migration path, with an idempotent milestone. Existing completed players keep access to their case history and all existing unlocks. Keep a distinct retry/reset confirmation. Do not treat completion as a solved accusation or as an instruction to begin the separate Lagos Star case.
3. Route new-story players to the new office/arrival beats and ordered first interviews using the existing interview, board and speech modules. Trigger the cliffhanger only after every new-story required statement is recorded. New players cannot reach the legacy solution via a hash or back button. Legacy players can continue their original case.
4. Keep The Lagos Star, The Broadcast Switch and standalone games on their existing banks and shared mechanics. The current case-map numbering and Level 1 ending links need a carefully tested, non-destructive migration so unrelated cases are not represented as Blackwood Levels 2–3; preserve their routes, direct access and earned unlocks. Keep Blackwood Levels 2–5 within the same investigation, without overwriting the other cases. Adapt the new approved bank into the Level 1 gate only; preserve 10 questions, 8/10 passing, and Word Connect's exact rules. A curated draw must use local history, distinct concepts, balanced difficulty/categories and safe exhaustion handling.
5. Add a metadata-rich source bank, validator, approved-only export, exact/normalized and candidate semantic checks, unit tests, and documented independent review. Automated similarity is advisory, not proof of uniqueness. Do not classify a draft as human-reviewed without a reviewer.
6. Test actual phone-sized and desktop browser gameplay, every voice and fallback, notebook and evidence visibility, failed and successful quiz, all connect words, cliffhanger, reload, replay, old in-progress and completed saves, and prior cases. Build before deployment; do not push a partial story.

## Research (concepts only; do not reproduce their questions)

- Logic Puzzles Online, *How We Make and Test Puzzles*: https://logic-puzzles-online.com/how-we-make-and-test-puzzles/ — independently check solvability, uniqueness and wording; difficulty still needs playtesting.
- Edaqa's Puzzle Grimoire, *Constraint Logic*: https://edaqasroom.com/grimoire/constraint-logic — multiple solutions must not be graded as a single unique answer; constraints and meaning of ordering matter.
- ExtraTricky, *Qualities of Well-Written Puzzles*: https://www.extratricky.com/blog/puzzle-construction — internally consistent, sufficient information and motivated deductions matter more than making a problem opaque.
- Game Developer, *What game devs can learn from Japan's most interesting puzzle magazine*: https://www.gamedeveloper.com/design/what-game-devs-can-learn-from-japan-s-most-interesting-puzzle-magazine — layered deductions and validation; mechanics should not substitute a renamed duplicate for an original puzzle.

## Known gaps

The new five-level story has not yet been verified live. Existing 395-question bank is not a collection of 395 independently reviewed brain teasers. Distinct puzzle ideas and answer explanations require review, and an automated text similarity tool cannot guarantee semantic originality or detect all ambiguity. No 500-question claim should be made without the evidence and review record.
