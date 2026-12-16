# Phase 2 — content quality audit and implementation

**Status: IN PROGRESS.** The owner authorised starting Phase 2 and pushing needed work. Phase 1 remains open: the time/deployment discrepancy, live-only legacy route and some external links require further investigation. Phase 2 work is proceeding in parallel with that unresolved baseline, not representing Phase 1 as complete. Preserve Adsterra and consent through Phase 9; Phase 10 remains gated on a Phase 9 pass and a separate explicit transition authorisation.

## Scope and methodology

The [content-quality triage](CONTENT-QUALITY-TRIAGE.csv) includes all 697 URLs from the Phase 1 sitemap inventory. Automated categorisation, an approximate word count, and the prior link-probe results are **leads**, not a judgment of accuracy, originality or value. Most pages remain marked for human editorial review. The baseline and route data are snapshots, not live Google indexing or account reports. Do not call this a completed page-by-page quality assessment.

Source-review priorities: (1) health, finance and safety claims; (2) paid opportunities with invalid application links or conflicting dates; (3) inaccurate claims that repeat across generated pages; (4) interactive tools and games whose value cannot be judged by static word count; (5) remaining listings, articles and guides. Avoid generic filler, fabricated reporting and unnecessary removal; where facts cannot be confirmed, record uncertainty instead.

## Section-by-section initial audit

| Section | What exists / value to test | Initial evidence and outstanding work |
|---|---|---|
| Writers: publication directory and opportunities | 303 publication records, structured dockets and official-source links | All 303 dockets pass structural checks; that is not a guarantee any current payment or status is correct. The AGNI case below demonstrates why rechecking primary sources matters. Inspect remaining automated 404 candidates manually and assess dates, fees, pay and eligibility. |
| Writers: guides and research | A large generated collection of practical pages and topic pathways | Full editorial review for overlapping advice, unsupported generalisations and practical value is pending. Do not merge solely on a similarity score. |
| Writers: browser tools | 49 interactive tools reported by the structural brand audit | Test actual calculations, accessibility, local storage, mobile use and help text; interactive tools should not be labelled thin because their initial HTML is brief. |
| Articles and essays | Six published Articles stories in the current build and a separate essays collection | Review factual statements, methods, dates, source links and image disclosures. The gambling article has been partially corrected below; remaining claims and other articles have not been fully fact-checked. |
| Detective games: landing, Blackwood, London and chapters | Interactive narratives with independent progress and replay | Earlier local and live play tests passed selected scenarios. Keep game logic, saves, identities and current ad behavior. Do not treat JavaScript-driven gameplay as empty solely from HTML word count. |
| About, contact, policies and funding disclosures | Existing trust pages, advertising and privacy disclosures | Presence is not proof of accuracy; inspect actual operator information and working contact path without inventing identities. Full policy verification belongs to Phase 3. |

## Implemented and live-verified corrections

### CQ-001 — AGNI listing: changed terms and application portal

**Impact:** High: stale pay, a dead application portal and missing fee information could mislead writers. **Source:** [AGNI’s own guidelines](https://agnionline.bu.edu/submit/) and [official Subfolio portal](https://agni.subfolios.com/submit). The guidelines state $30 per printed/printed-out page for prose and $50 for poetry, up to $300; translations receive 50% more. Online main-genre submissions cost $3; a waiver can be requested and mail submissions are free. The old Submittable link was replaced with the official current portal. Worldwide eligibility, response guidance, rights, AI policy, simultaneous submissions and reading-period text were also corrected from the source.

The guidelines describe recurring reading periods while the portal itself displayed **“There are no open calls for submission.”** Because these observations do not prove a specific future opening or continuing closure, the page now says status needs verification and directs readers to check the portal. The official source was read; `lastVerified` is set to the session's reference date, 2026-11-19. Clock disagreement noted in the baseline remains a reason to verify time-sensitive state separately. The response band is the non-numeric `months`, with the actual two-to-four-month online response shown as text.

**Files:** `content/opportunities.json` and generated pages and indexes. **Tests:** source-data regression test; 303-docket structural audit; route, filter, build and metadata checks. **Status:** VERIFIED live in release `c1486d9`: HTTP 200, expected corrected text present in a mobile browser, and live HTML byte-matches the local artifact. The sampled page retained its Adsterra loader. This does not establish ad fill, approval or policy compliance.

### CQ-002 — gambling article: mathematical claims and source attribution

**Impact:** High: financial and health-related claims require careful sourcing. The [Hegarty and Whelan paper](https://www.tandfonline.com/doi/full/10.1080/00036846.2025.2507979?af=R) explicitly says its soccer results are an equal-weighted average across available home, draw and away bets, **not** an average across bets actually placed. The article had generalised 8.7% to a typical individual bet and implied that a loss became nearly certain after a fixed number of bets. It also treated an operator's own reported win as independently verified, despite inconsistency in reported figures. The [Calabar research](https://link.springer.com/article/10.1007/s44192-025-00214-5) reports an odds ratio, not a risk ratio; its university sample does not describe the whole Nigerian market.

**Action:** Corrected the study scope, explained the overround without presenting it as guaranteed profit, removed the deterministic claim and universal accumulator assertion, distinguished an odds ratio from a risk ratio, confined the sample claim to its population, attributed the operator's claim, and added a visible correction. This is a **partial** fact-check of the story, not certification of every other statement. No invented interviews, quotes or lived experience were added.

**Files:** `content/articles/the-life-of-an-addicted-gambler.md`, generated article and homepage excerpt. **Tests:** correction-specific regression tests, article method verification and build/metadata checks. **Status:** VERIFIED live in release `c1486d9`: HTTP 200, expected corrected text present in a mobile browser, and live HTML byte-matches the local artifact. The sampled page retained its Adsterra loader. This does not establish ad fill, approval or policy compliance.

## Tests and advertising preservation

- Build passed with a fixed reproducible date matching the prior generated artifact. `validate`, `verify:allowlist`, `verify:titles`, `verify:dockets`, `verify:methods`, `check:links`, `check:ai`, `check:adsense`, `check:play`, `check:content-quality`, `validate:oppfilter` and `check:brand` passed within their documented scopes.
- The complete `npm test` sequence reached its final content-quality test successfully; the browser gate reported 2,082 rendered cases across 694 routes and three viewports with zero failures. The initial command wrapper timed out while the browser gate continued, so its final result was verified from the completed test log. `test:ads` separately passed 17 consent/ad-loader checks. No Adsterra configuration, loader, injection scripts, consent scripts, ad placements or game data/scripts were intentionally changed. A pre/post generated-HTML comparison of ad-band, Adsterra/Google ad and CMP script markup across the published HTML artifact found **zero changed signatures**; this static comparison and simulated tests are not a comprehensive live policy or creative review.
- Rebuilding touched many generated pages because shared Writers statistics and lists derive from the corrected publication record. This is expected propagation, not hundreds of independent content rewrites. Review the release diff and verify the live pages after pushing.
- `scripts/tests/test_phase2_content_corrections.py` checks key record fields, uncertain submission status and the correction; it does not automatically validate live publisher claims in the future.

## Remaining high-priority issues and required work

| ID | Area | Problem / action | Status | Evidence / commit |
|---|---|---|---|---|
| CQ-003 | Other external 404 candidates | Review the remaining candidate destination links against official sources; fix only verified replacements or mark genuinely uncertain. | AUDITING | `EXTERNAL-404-AFFECTED-PAGES.csv`; Phase 1 automated HEAD + GET. |
| CQ-004 | All published Articles and essays | Fact-check remaining claims, dates and sources; correct with transparent notes where needed. | NOT STARTED beyond CQ-002 | Six stories passed method-structure checks, not full fact checks. |
| CQ-005 | 303 publication records | Recheck pay, fees, official channels, eligibility, rights and current status against official guidelines in prioritised batches; record honest verified dates. | IN PROGRESS | AGNI reviewed; other records pending. |
| CQ-006 | Guides and tools | Review individual usefulness, overlap and evidence; exercise actual tool calculations and error paths. | NOT STARTED | 49 structurally interactive tools; no broad functionality claim. |
| CQ-007 | Games and static descriptions | Review usefulness and instructions while preserving saves and mechanics. | AUDITING | Selected gameplay tests passed in baseline. |
| CQ-008 | Trust | Verify accurate owner/editor information, real contact functionality and accurate funding/privacy disclosures. | NOT STARTED | Do not invent identity or claim a policy review occurred. |
| CQ-009 | Time/host mismatch | Confirm the actual deployment environment and date authority before relying on date-based listing-status warnings. | BLOCKED | Baseline P1-005; no new closure status inferred from the system clock. |
| CQ-010 | PRISM international listing | Official guidelines show a CAD $3 reading fee and inclusive-access option, strict AI restrictions, submission and payment restrictions, and a different Submittable URL; the current listing omits or misstates these details. Research and correct in the next controlled batch; do not infer current open status from dates alone. | AUDITING | [PRISM official submission guidelines](https://prismmagazine.ca/submit/), compared with `content/opportunities.json`. |

Phase 2 is not complete until prioritised important pages receive real editorial assessment, material accuracy problems are addressed and tested, and remaining external/manual dependencies are documented. Do not promise AdSense approval or claim Google has reviewed the site.
