# Brain-teaser bank — work in progress

## Live classic mix (current)

The detective interview quiz now draws five questions, passing at four. Each mixed paper includes one of 12 traditional brain-teaser concepts (newly worded, not claimed as original inventions) and one of 12 typed word clues, plus vocabulary. The separate word laboratories remain synonym/antonym quizzes, also five with four to pass. The classic answers have been checked, with programmatic enumeration for the box and bridge puzzles and arithmetic or structural tests for others; these are not independent human review or player-tested difficulty. These 24 live items are separate from, and do not approve, the 35 staged original drafts or count toward the 500-original-question goal.

## Inventory

The current shared detective multiple-choice bank contains **395** entries (151 logic, 79 synonyms, 79 antonyms, 70 meanings, 16 case). It is also used by Cases 2 and 3, so it has not been changed. Level 1 additionally uses the existing Word Connect bank of **250 sets**.

New staged material: **35 original drafts**, none approved and none in gameplay. Category counts: logic 6; detective reasoning 6; mathematical 6; pattern 4; situational 4; word teasers 3; spatial 3; lateral 2; riddles 1. Proposed difficulty: level 2 = 9; level 3 = 21; level 4 = 5. These are preliminary author labels, not player-tested difficulty. No level 1 or level 5 items have yet been drafted.

## Results

`scripts/validate-brain-teasers.py` checks required fields, four-option format, option/answer agreement, status, reviewer metadata, duplicate IDs and concept IDs, normalized prompt and option duplicates, and normalized matches against the existing 395-question bank. As of this snapshot: **0 structural errors, 0 exact/normalized matches**. Its lexical similarity scan produced **0 review candidates** at its current threshold. This is *not* a semantic proof: paraphrased versions of the same logical idea can still go undetected, and the existing 395 entries have not been independently re-reviewed here. Verification of answer logic, fairness, authorship and difficulty still requires separate review. Validation tests: `python3 -m unittest discover -s scripts/tests -p 'test_brain_teaser_validation.py'`.

The approved-only export currently refuses to create a file because no item has passed documented review. The selector at `assets/detective/engine/puzzle-selector.js` is a staged reusable module, **not connected to the live game**. It selects only approved content, balances caller-supplied categories/difficulties, excludes duplicate concepts within a paper, prioritizes unseen content and otherwise uses oldest-seen content after a cooldown, and returns a shortage instead of silently making a short paper. It stores shown IDs and concepts in a separate, browser-local key when available; it does not touch case saves. Run `node scripts/tests/test_brain_teaser_selector.js`. Without browser storage a caller must keep session history in memory; that integration is not implemented.

## Concrete expansion and release pipeline

1. Add hand-authored, non-derivative drafts as metadata-bearing records. Cover all nine supported categories, with a mix of five difficulty levels. Do not count superficial parameter changes as separate concepts.
2. Run structural, exact/normalized and lexical-similarity checks against both the existing bank and all candidate records. Triage candidate pairs manually; also conduct independent concept-level similarity review because lexical matching misses rewordings. An automated semantic model could assist, but must not be described as a guarantee of originality.
3. For every candidate, have a reviewer solve from the question alone, check every distractor, compare the explanation, seek alternative valid answers and document a reviewer. Where feasible run an independent enumerator or calculation test. Reject or revise ambiguous items.
4. Test representative candidates in the real four-option mobile UI, including long prompts and all answer positions. Player-test difficulty; then update labels based on reasoning complexity, not obscure vocabulary. Include enough genuinely multi-step material before claiming expert coverage.
5. Transition `draft → reviewed → approved` only after recorded checks. Export approved content into a separate generated asset; never silently change the 395-question shared bank. No runtime question generation.
6. Integrate the staged selector into the rewritten **Level 1 only**. Track only questions actually displayed, maintain memory fallback if storage is unavailable, avoid repeated concepts, meet requested category and difficulty targets when enough reviewed content exists, and surface a shortage safely under the current five-question, four-to-pass rule. Run full browser/save/replay tests before release.
7. Continue batches until at least 500 genuinely distinct, approved questions exist. Report approved—not drafted—counts, unresolved semantic candidates, independent review coverage, difficulty gaps, mobile results and the available fresh-pool size. Do not fill the bank with superficial reskins.

## Remaining gaps

- All 35 questions need independent answer, ambiguity, originality and difficulty review; none are production-approved.
- Questions are not yet integrated or tested in the gameplay UI on mobile.
- The similarity check is lexical and incomplete; true semantic screening and concept-level human review remain necessary.
- The selector is not yet connected to game selection, and the existing shared selection in production is unchanged.
- 465 additional approved questions would be needed to reach 500 even if all drafts were approved; currently the gap is **500**.
