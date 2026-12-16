# Phase 1 — website inventory and baseline audit

**Status: AUDITING — baseline evidence collected; full Phase 1 verification remains open.** This is a read-only audit of the site and repository, not an AdSense approval assessment or a claim that every page has been editorially evaluated. The repository inspected was `Ojeology/nextclip`, local branch `main`, HEAD `d581803` (Make London mystery discoverable in search). The source tree included one pre-existing untracked private detective-design document; it was not read, changed or included in this report.

**Time caveat:** The authoritative session date is 19 November 2026, but the execution environment and observed HTTP server produced December 2026 timestamps, and the deployed Writers page displays a December 2026 edition. Investigate the workspace and deployment clocks before relying on date-sensitive status, audit timestamps or deadline warnings; do not treat those clocks as the authority for the session date. Do not assume the computer-generated warning about three expired listing deadlines proves they are closed. This audit does not set or alter a system clock.

## 1. Executive summary

- **London is now live** at `/play/detective/london/`, with `index,follow`, a self-canonical and a live child-sitemap entry. Sitemaps are hints, not indexing guarantees.
- The static inventory has **746 local HTML files**. An additional live legacy detective URL not found in that artifact brought the number of known URLs checked to **747**, all HTTP 200 on GET. This is not a claim to have discovered every possible alias, query URL, dynamically generated URL or live-only stale route. Response 200 does not prove all pages are good, intended or useful.
- The live sitemap index and child sitemap contain **697 unique URL entries**; in the local-file route comparison those 697 returned 200 without a final redirect, self-canonicalised and did not declare `noindex`. There were no missing titles or descriptions and no duplicate exact titles or descriptions in that set.
- The local static link check resolved **120,931 internal link references across 746 pages** within its checker’s scope. That does not prove all deployed links, dynamically rendered links, CSS assets or third-party services work.
- **502 distinct external anchor destinations** were probed using HEAD. Eleven returned 404 on HEAD and a subsequent GET; automated results still require human confirmation and a suitable replacement before editing. Other HEAD errors include 39 forbidden, 10 network/timeouts, 2 method-not-allowed and 1 rate-limited; none should automatically be labelled broken.
- A live HTTP/host discrepancy was found at the retired detective legacy route. Live HTTP serves a 200 noindex document; the browser then moves to the current investigation. The local published tree has no file there and the local Node server specifies an HTTP 301. Do not erase old saved progress or assume the cause; inspect hosting and build cache before any fix.
- Mobile lab results on three URLs show performance and accessibility leads, not a real-user Core Web Vitals assessment. The PageSpeed Insights API was unavailable due to HTTP 429 quota. Adsterra remained untouched.

## 2. Inventory and supporting files

| File | Meaning and limits |
|---|---|
| [ROUTE-INVENTORY.csv](ROUTE-INVENTORY.csv) | URL, broad class, live response/final URL, title, description, canonical, H1, robots, sitemap membership, inbound static links, JSON-LD count, asset-path leads and approximate words. The editorial quality field is deliberately **not assessed**. |
| [ROUTE-INVENTORY.json](ROUTE-INVENTORY.json) | Same records in machine-readable form. |
| [INVENTORY-SUMMARY.json](INVENTORY-SUMMARY.json) | Technical aggregate of the route sweep. |
| [PUBLIC-FILES.csv](PUBLIC-FILES.csv) | 1,503 public artifact files, sizes and SHA-256 hashes. |
| [DUPLICATE-PUBLIC-FILES.csv](DUPLICATE-PUBLIC-FILES.csv) | Six groups of byte-identical local public files; duplicates are not evidence that deletion is safe. |
| [EXTERNAL-LINKS-HEAD.csv](EXTERNAL-LINKS-HEAD.csv) | HEAD results for 502 unique static anchor URLs, including query strings. |
| [EXTERNAL-404-AFFECTED-PAGES.csv](EXTERNAL-404-AFFECTED-PAGES.csv) | 11 automated HEAD+GET 404 targets and 12 exact static-page references. Validate in a browser/against official sources. |
| [LIGHTHOUSE-SUMMARY.json](LIGHTHOUSE-SUMMARY.json) | Mobile lab category scores, measurements and selected audit nodes. Raw lab files retained separately in the workspace at `/home/user/BRYME-phase1-lighthouse/`; they may include third-party network URLs. |
| [BROWSER-SAMPLE.json](BROWSER-SAMPLE.json) | Four observational live browser checks; no ad clicks or consent choices. |
| [CONTENT-TRIAGE.json](CONTENT-TRIAGE.json) | Static exact-main-text and schema-type counts; neither near-duplicate detection nor editorial quality review. |
| [MASTER-ROADMAP.md](MASTER-ROADMAP.md) | Status, prioritised issues, actions and phase gates. |

**Discovery method:** Enumerate the local `public/**/*.html` tree, translate `index.html` files to directory URLs, then add one separately observed live-only legacy URL. Fetch live pages with four concurrent GETs. This covers the known generated pages but not an infinite universe of query parameters, legacy routes or live-only files. Local inbound-link counts use static anchors, not browser-rendered navigation. Asset checks cover statically referenced local script/image/source/stylesheet/icon/preload URLs and local artifact existence, not every CSS URL, `srcset`, dynamic request or live response. Root and child sitemap XML were fetched live; the route comparison used the local child list after confirming live London was present. The route script is [phase1_inventory.py](phase1_inventory.py).

### Broad route classes (747 checked)

| Class | Count |
|---|---:|
| Individual publication pages | 303 |
| Writing guides / learn pages | 243 |
| Writers and supporting pages | 83 |
| Browser tool URLs | 50 |
| Publication directory / opportunities URLs | 31 |
| Articles and topic URLs | 10 |
| Legal and policy pages | 8 |
| Games and support | 6 |
| Detective and investigation URLs, including live-only legacy URL | 6 |
| About / contact | 3 |
| Other utility / supporting URLs | 3 |
| Homepage | 1 |

These are path-prefix classifications, not counts of distinct completed tools, articles or games. Some entries are indexes, utility files, test harnesses, deliberate noindex pages or historical routes. The current build validator separately reports 745 HTML files, 697 indexable and 47 noindex pages under its own exclusions and counting rules; the raw tree contains 746 HTML files including verification files. Never add these counts without checking definitions.

## 3. Repository and publishing architecture

- `content/` contains publication opportunity data, allowlists, play data, article and essay Markdown, and hub JSON. `assets/` contains source assets. `scripts/` includes Python generators, injection scripts, validators and tests. `writers/` and root-level generated files are intermediate/generated surfaces; `public/` is the deploy artifact inspected. `server/server.js` is a Node static-serving implementation with response headers and redirect logic. Game data and JavaScript are separate from editorial content.
- `npm run build` is a multi-step generator pipeline that builds content, routing, `public/`, game pages, metadata and AI-discovery files, then injects analytics, consent, ads, breadcrumbs and sources. A previous pinned build of HEAD completed and passed deterministic rebuild checks. This Phase 1 audit did not rebuild or modify website code.
- CI `.github/workflows/` runs Node 22 / Python 3.12, `npm ci`, a pinned build and reproducibility check, `npm audit` and `npm test`. The current local `npm audit --audit-level=high` reported zero known vulnerabilities at the time of the check; it is not a comprehensive security audit.
- `render.yaml` describes a static Render blueprint and routes, while comments and the live legacy response show deployment behavior must not be inferred from that file alone. At the baseline, a deployment commit identifier was not independently established. Later the public `/deploy-commit.txt` returned `a03a2ac0416f683e5c9c0f49f69f608f18a55d40` after the Phase 2 content release; the marker is corroborating evidence, not proof of every route. Ten sampled live pages/assets, including London, the homepage, a publication page, a tool, game pages and the Adsterra loader, matched the local artifact byte-for-byte. This is strong sample evidence, not proof of the deployed Git commit or every file.
- The local public artifact totals 70,048,772 bytes. Largest examples: six detective PNG portraits at approximately 2.17–2.47 MB each; `pdfjs.worker.min.js` 1,087,212 bytes; `play-definitions-data.js` 918,124 bytes; `pdf-lib.min.js` 525,099 bytes; `play-data.js` 390,535 bytes. File size alone does not prove any resource is loaded on every page or should be removed. Inspect dependency and usage before changes.
- Exact duplicate groups include duplicated root/writers favicons and service workers, sitemap copies and two identical icon assets. Their roles, compatibility and deployment dependencies have not been fully evaluated; **do not delete**.

## 4. Search and discovery baseline

- Live `/robots.txt` declares the root sitemap index and the Writers child sitemap. The wildcard group allows public routes while disallowing source/development directories. It explicitly disallows CCBot, Meta-ExternalAgent, Amazonbot and Bytespider; do not assume all AI crawlers are allowed. Whether to change access is a policy decision. `llms.txt` and `llms-full.txt` are generated; their presence does not guarantee AI visibility.
- The live root sitemap index refers to `https://thebryme.com/writers/sitemap.xml`. Local checks found 697 unique entries, no duplicate listings, and no missing allowlisted routes. The root and child files return HTTP 200. Validate future live changes rather than assuming sitemap processing or indexing in Google.
- On all 697 local-sitemap page URLs: live status 200, no final redirects, one extracted self-canonical, an extracted title, description and H1; no `noindex`; no case-insensitive exact duplicate extracted title or description groups. The existing `validate` check also passed its stricter structural tests. None of this establishes ranking, Google-selected canonical or indexing.
- JSON-LD parsed without syntax errors in the known-page HTML crawl. Static triage found common schema types including `Article`, `BreadcrumbList`, `Organization`, `WebSite`, `WebApplication` and `VideoGame`; schema presence and JSON syntax **do not prove semantic accuracy or rich-result eligibility**. No microdata `itemscope` was observed on the 697 local sitemap pages by the static scanner. External schema validators and representative manual review are still needed.
- The route inventory records 18 sitemap pages below 300 approximate main-text words by this audit's HTML parser. The existing AdSense audit used a different method and recorded 76 below 300. These counts are **triage heuristics**, not Google thresholds, a thin-content determination or a reason to add filler. Exact static normalized main-text comparison found zero identical groups; it cannot detect near-duplicates or judge actual originality.
- Image scan found no `<img>` lacking an `alt` attribute on local sitemap-page HTML. It does not judge whether alt text is meaningful, image performance, CSS backgrounds or dynamically inserted images.
- The no-slash publication sample `/writers/writing/the-republic` returned 200 while canonicalising to its slash form. This is duplicate URL access, not a missing canonical. The live legacy `/writing/the-republic/` sample gave a 301 to the current route. A made-up path returned a real 404. Wider redirect/alias testing remains open.

## 5. External links and content trust

The 11 HEAD+GET 404 candidates include links on AGNI, Rest of World, Wired, Writers Digest and several other listing pages; two source pages reference the same Taylor & Francis submission URL. `EXTERNAL-404-AFFECTED-PAGES.csv` maps each to its referring page. Sites can block probes, move URLs or close submissions; verify with official sources before changing a link or a listing status. The link sweep covers static anchor URLs in the local artifact, not JS-generated links, form submissions, all citations, all images or every third-party resource. Status codes capture one point in time.

`verify:dockets` checked 303 publication records and found 1,370 explicitly disclosed unanswered fields; a disclosed unknown is not automatically false, but the scale is a content-maintenance concern. `verify:methods` passed 61 structural article-method checks across six published stories; the test does not verify factual claims or prove original reporting. Actual source accuracy, editorial originality, near-duplicates, completeness and suitability for the full indexable collection are **not yet established**. No route-level “substantial unique content” verdict has been invented.

## 6. Advertising, privacy and analytics — observation only

- `site.config.json`, the generator and current documentation show Adsterra enabled with a consent-aware loader and multiple configured formats, including a Social Bar and display/native placements. Actual served creatives and user-specific consent behavior vary. A live browser sample observed non-Google ad-network requests and ad containers on home and a publication page. London showed no ad containers or observed ad-network requests in the sampled browser session. This is not an exhaustive advertising/consent compliance review.
- The Google AdSense client/verification snippet and public `ads.txt` entry exist; the prior local readiness audit found 696 of 697 indexable pages with a Google snippet and no locally configured AdSense native unit. Google advertising-related network requests appeared in two browser samples; such requests do **not** establish account approval, ads actually rendered, earnings or the dashboard's Auto ads setting. The account status and Auto ads controls require the owner’s account.
- GA4 and Google consent-related integration exist in configuration and live source. The browser sample observed Google Analytics/tag-manager requests. Policy accuracy, legal consent requirements, geographically-specific behavior, network loading after actual consent choices and external account settings have not been independently established.
- **No advertising, consent or policy files were modified by this audit.** Do not remove or disable Adsterra until the explicit Phase 10 gate.

## 7. User experience and performance baseline

A local headless Chromium run with Lighthouse 12.8.2 used mobile simulation and the default throttling settings. The London and publication runs overlapped, so machine contention may influence timings. A single lab run is a lead, not a repeatable benchmark or real-user field metric. INP is not obtained from these lab runs; use actual Chrome UX/Search Console field data when available. Score values are not guarantees.

| Page | Performance | Accessibility | SEO | LCP | CLS | Total blocking time |
|---|---:|---:|---:|---:|---:|---:|
| Homepage | 72 | 96 | 100 | 1.4 s | 0.082 | 1,680 ms |
| `/writers/writing/the-republic/` | 79 | 92 | 100 | 1.3 s | 0.000 | 960 ms |
| London mystery | 66 | 100 | 100 | 6.0 s | 0.086 | 420 ms |

The lab reports flagged homepage color contrast, publication page link accessible names and ad-label contrast; London also had non-scoring sound/music label-content-name-mismatch findings despite an accessibility score of 100. `npm run validate:contrast` separately passed 830 measured pairs on 16 routes, three viewport sizes and two themes; its limited coverage does not invalidate Lighthouse's different findings. Reproduce, understand and prioritise the exact elements, without changing advertising behavior in this phase.

A separate browser sample at 390×844 and 1365×900 observed no document-wide horizontal overflow or uncaught page errors on the four sampled views; this is not a complete visual, keyboard or device test. On live production, London five-chapter play/save isolation, the ten-level journey and two-case map tests passed, including their mobile/desktop and save scenarios. The local game consistency check passed 339 checks. These do not establish that every tool and game state works.

## 8. Tests run during this phase

- `npm run check:brand` — no structural findings in the tool's Writers scope.
- `npm run verify:dockets`, `npm run verify:methods` — passed; factual and date caveats above remain.
- `npm run check:links` — 120,931 local internal references resolved, within checker scope.
- `npm run validate` — passed structural/HTTP checks with the date-sensitive record warning noted above.
- `npm run check:ai` — passed local discovery checks.
- `npm run validate:contrast`, `npm run check:play`, and three live Playwright detective test suites — passed within their respective scopes.
- `npm audit --audit-level=high` — no reported vulnerabilities in installed dependency metadata.
- PageSpeed Insights API — **blocked (HTTP 429 quota)**. Local Lighthouse evidence recorded instead. No Search Console, AdSense, Bing Webmaster account, real-user field metrics or official rich-result validator results were available.

## 9. Priorities and unresolved gates

1. **P1-005 — date discrepancy:** investigate the workspace and deployment clocks and future-dated source metadata before any automatic deadline or edition corrections. The date-dependent warning is not a finding of closure.
2. **P1-001 — deployment/legacy mismatch:** inspect the actual host and stale build artifacts; preserve saves and test HTTP plus browser behavior before changing anything.
3. **P1-002 — external links:** review the 11 HEAD+GET 404 candidates against official sources and find accurate replacements; do not mark publications closed solely from link failures.
4. **P1-003 / P1-004 — accessibility and performance:** reproduce reported contrast and accessible-name issues; repeat sequential performance tests and obtain real-user metrics. Ad-related UX findings remain documented; do not alter Adsterra at this stage.
5. Complete the route-index policy review, per-page editorial quality assessment, live/asset/redirect coverage, mobile and accessibility checks, and actual Google/Bing account review. Full route/quality inventory and Search Console evidence are pending; Phase 1 should not be declared fully verified on this baseline alone.

**Proposed order once the owner approves broader implementation:** address verified date/deployment and broken-source trust problems, then the content/trust phases, technical SEO and structured data, usability/performance, organic growth, and external-account evidence. Conduct the formal Phase 9 gate. Phase 10 requires a separate explicit instruction after that gate. No ranking or approval is guaranteed.
