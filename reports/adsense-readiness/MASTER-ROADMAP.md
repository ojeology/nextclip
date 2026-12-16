# BRYME — AdSense, search and discoverability roadmap

## Scope and guardrails

This is a phased website-wide improvement project, not a promise of rankings, indexing or AdSense approval. The owner has authorised Phase 2 and execution of the roadmap, including needed pushes. Phase 1 uncertainties remain open; document them and do not represent them as resolved. Follow phase gates and preserve the separate Phase 10 authorisation requirement. Preserve content, games, saved progress, routes and working integrations; do not fabricate sources, identities, research, credentials or claims.

**Adsterra is to remain unchanged through Phases 1–9. Phase 10 requires Phase 9 to pass and separate explicit owner authorisation.** Record any advertising-related findings; do not alter scripts, placements, settings or consent as part of the Phase 1 audit. Account-only actions must be documented as pending, not claimed complete. Never submit an AdSense application without the account owner.

## Phase status

| Phase | Status | Evidence / gate |
|---|---|---|
| 1. Inventory and baseline | AUDITING | [BASELINE-AUDIT.md](BASELINE-AUDIT.md); technical inventory and sampled UX/performance evidence collected. Editorial judgments, certain live-route/hosting questions, external-link confirmation and real-user data remain open. Do not represent the entire baseline as verified. |
| 2. Content quality | IN PROGRESS | [CONTENT-QUALITY-AUDIT.md](CONTENT-QUALITY-AUDIT.md): two source-backed corrections implemented locally; content-by-content review and production verification remain open. |
| 3. Brand, trust and policies | NOT STARTED | Must reflect actual operator, funding, storage, analytics and ad practices. |
| 4. Technical SEO | NOT STARTED | Validate live deployment as well as generated artifact. |
| 5. Structured data and AI discovery | NOT STARTED | Syntax is not semantic or rich-result validation. |
| 6. Performance, accessibility, security | NOT STARTED | Lab leads collected as baseline; full device and real-user testing pending. |
| 7. Search intent and growth | NOT STARTED | Research real topics and query evidence; do not invent volumes. |
| 8. Search Console and external validation | BLOCKED | Requires owner-provided access or exports; no account access assumed. |
| 9. Pre-AdSense readiness gate | NOT STARTED | Requires evidence and critical issues resolved. |
| 10. Adsterra transition and AdSense | BLOCKED | Phase 9 pass **and** explicit owner authorisation. Never assume submission or approval. |

## Issue register

Status values: NOT STARTED · AUDITING · IN PROGRESS · BLOCKED · IMPLEMENTED · TESTING · VERIFIED · COMPLETE. Priority reflects potential impact, not a claim of a Google policy violation.

| ID | Area / location | Finding and why it matters | Proposed next action | Status | Test and result | Commit |
|---|---|---|---|---|---|---|
| P1-001 | Live retired `/play/detective/legacy/`; deployment | Live HTTP returns 200 with an old noindex HTML page; local artifact has no file and local Node code specifies 301. Browser subsequently arrives at current detective page. The hosting/redirect discrepancy and scope of stale files are unverified; saved games must be preserved. | Investigate deployed host, build cache and client navigation before proposing a safe, save-preserving correction; verify HTTP and browser behavior. | AUDITING | Live HTTP 200; browser finishes at `/play/detective/`; local artifact and `server/server.js` inspected. | None; report only |
| P1-002 | 11 external destinations on 12 static page references | Automated HEAD and GET both returned 404. Broken or moved submission/source links can mislead visitors; server-side blocking can also produce a 404. | Manually verify each official destination, then propose accurate corrections only where justified. See `EXTERNAL-404-AFFECTED-PAGES.csv`. | AUDITING | 502 distinct external URLs from static anchors; 11 returned 404 to HEAD and recheck GET. Other failures are not counted as confirmed broken. | None; report only |
| P1-003 | Publication navigation; homepage and ad labels | Lighthouse identified potentially inaccessible link names and low-contrast elements. Existing contrast script passed its narrower sample, so coverage and actual styles need reconciliation. | Reproduce with screen reader/keyboard and contrast tooling. Do not change ad functionality or creative. | AUDITING | Three mobile Lighthouse samples; details in `LIGHTHOUSE-SUMMARY.json`; `validate:contrast` passed 830 sampled pairs. | None; report only |
| P1-004 | London, home and publication page performance | Single mobile lab runs show slow London LCP and home/main-thread blocking under the test setup; results are not field Core Web Vitals. | Repeat serially and on more page types/devices; check field data once accounts are available; address non-ad-related causes only after approval. | AUDITING | Lighthouse 12.8.2 local lab; results in baseline. PageSpeed API returned 429. | None; report only |
| P1-005 | Build date, published editions, time-sensitive records | Audit reference date and audit environment/site timestamps conflict; the site displays a December 2026 edition. Date-derived warnings and freshness cannot be relied on without independent clock verification. | Confirm current date and deployment clock with owner/host and recheck listings and dates before changing them; never mark a record verified from elapsed time alone. | BLOCKED | Site output and tool/server timestamps observed; audit reference date is 19 November 2026. | None; report only |
| P1-006 | Sitemap vs non-sitemap URLs and crawlers | Some intentional noindex and utility pages exist; robots explicitly disallows several named bots, while the wildcard allows ordinary crawling. Appropriate coverage is a policy decision, not automatically a defect. | Review intended crawler access and route-by-route index policy; do not blanket-index or change robots without approval. | AUDITING | Live robots, generated sitemap and route inventory. | None; report only |
| P1-007 | Google services and live AdSense configuration | Site code includes the Google client and public ads.txt but site audit finds no locally wired AdSense unit; a browser requested Google ad-related endpoints. Account approval and Auto ads settings are unknown. | Ask owner for account status/exports and verify actual dashboard settings; do not infer approval or active revenue from requests. | BLOCKED | `check:adsense` from prior build, live browser network sample and config inspection. | None; report only |
| P1-008 | Whole-site content and semantic quality | A technical crawl and word counts cannot establish originality, factual accuracy, completeness or unique value of 697 pages. | Conduct phased, page-level editorial review with real source verification, recording judgments and actions; no filler or invented reporting. | IN PROGRESS | Phase 2 triage and two corrections; remaining human-review fields still unassessed. | Phase 2 release pending |

## Decision gate

The owner has directed us to start Phase 2. Phase 1 uncertainties remain open and must be investigated, not treated as passed. Continue the content audit in controlled batches, report account-dependent actions separately, and do not declare a phase complete until its critical work is verified. Phase 10 still requires the Phase 9 gate and separate explicit authorisation.
