# BRYME Detective Games — Rebuild Report

**Branch:** `detective-rebuild` → `main` · **14 commits** from `9dc22f2`
**Status:** Steps 0–16 complete. Episode 1 is live and playable on a phone.
**Old state preserved:** `archive/pre-detective-rebuild` @ `9dc22f2`

Supersedes `docs/DETECTIVE-REBUILD-REPORT.md` (the steps 0–14 interim).

---

## 1. What shipped

**One game instead of four.**

`/play/` is now BRYME Detective Games: Episode 1, The Blackwood Case. Vocabulary
Clash and Word Connect are not pages any more — they are challenges that open
*inside* an interrogation, when the story needs them. Word Detective is the
Laboratory, which analyses the statements the player actually collected. There
is no second game to browse to and no route that competes with the case.

The player's path: landing → tap → eight-line spoken briefing → suspect board →
interview (gated) → statements → notebook → laboratory → comparison → second
interview → accusation → verdict.

Progress persists under one key, `bryme-detective-case-001`. Statements are
immutable once recorded. The guard in `engine/state.js` refuses every screen the
player has not earned, and it is the same code the tests exercise — there is no
test copy.

**Three old routes retired.** `/play/vocabulary-clash/`, `/play/word-connect/`
and `/play/word-detective/` 301 to `/play/detective/` via `render.yaml`, and the
pages are purged from the artifact on every build. Per the owner's decision they
are gone, not kept alongside.

## 2. The numbers

| | |
|---|---|
| Case data | 5 suspects, 25 statements, 6 conflict rules |
| Culprit | the butler (`david`), key contradiction `pantry` |
| Engine | 3,268 lines across 13 files |
| Detective tests | **127** (journey 40, guard 36, visual 20, resilience 14, funnel 7, accusation 10) |
| Pre-existing suite | **487** (gameplay 50, mobile 124, experience 51, campaign 153, deduction 32, wrongverdict 59, entrances 11, gate 7) |
| Build gates | 10 of 10 |
| Internal links verified | 120,385 |

## 3. Verification, and how it was done

Everything below was run **against a clean clone with `public/` deleted**, not a
dirty tree — the routed allowlist only regenerates on a clean build, so a dirty
`npm run validate` fails by design and proves nothing.

**10/10 build gates pass:** `verify:allowlist`, `verify:titles`,
`verify:dockets`, `validate`, `validate:contrast`, `check:adsense`,
`check:brand`, `check:links`, `check:ai`, `check:play`.

**Every browser suite passes**, including all 614 assertions across the twelve
files above.

**Production verified independently of the deploy log:** the live page was
loaded in a real browser at 360/768/1280 and measured — five suspects present,
crawler text hidden, no dead ad band, no painted empty toast, zero sideways
scroll at every width.

## 4. The eight bugs found, and what found them

This is the part worth reading. Seven of the eight were in code I had already
marked done and had passing tests for.

**1. A production-only CSP failure.** The case file shipped as an inline
`<script>`. The site sends `script-src 'self' https:` with no `'unsafe-inline'`,
so it would have been blocked in production — and *only* in production, because
the local test server sends no CSP. Caught by `check-play`; confirmed by
replaying the real header in a browser.

**2. All three engines hardcoded their own URL.** "Next level" was
`'/play/word-connect/?level=N'`. Correct while they owned those routes; a trap
the moment the routes became 301s. Now built from `location.pathname`.

**3. An empty ad band could reserve 300×250.** The collapse depended on the
loader having run. No loader — consent refused, ad blocker, noindex page — meant
a labelled void on screen. The band now sets its own six-second deadline.

**4. The landing had no suspects on it.** The brief asks for five. I shipped a
headline, a button and empty space; the five people were only reachable *after*
the briefing. This is what "images and all are still missing" meant.

**5. The crawler paragraph was shown to players.** A 426px block of prose
written for search engines sat under the hero for every human visitor.

**6. The empty shell reserved a viewport.** `min-height: 100dvh` on a container
waiting for its fetch — a ~900px blank that read as broken layout.

**7. Empty toasts painted.** Both hid with `transform`/`opacity`, which leaves
padding, background and shadow in the paint tree. That was the black pill.

**8. The sound row splayed at 360px.** Four siblings wrapping into three lines
with both sliders detached from their buttons.

Bugs 4–8 were all invisible to a suite that was green. Fixing 8 introduced 76px
of horizontal overflow, which the visual test caught immediately — the fix for a
layout bug being worse than the bug is normal, and it is why the visual test
exists.

**What this says about the testing.** My tests checked behaviour: right
headline, gate works, ads valid, no console errors. All true. The page still
looked broken, because nobody had *looked at it*. `tests/detective-visual.js`
exists now specifically to close that gap.

## 5. Judgement calls you may want to overrule

**The three engines are still built, but not published.** They live at
`/play/_engine-harness/`: unlinked, `noindex`, `robots`-disallowed, off the
sitemap, off the allowlist. Reasons: the mechanics inside the case are ports of
those files; eight suites drive the real engines through those pages; rollback
is one flag. No player can reach them. If you want them deleted outright, it is
a one-line change.

**Consent is not re-implemented.** The site already ships GA4 Consent Mode v2
with `analytics_storage=denied` in the EEA/UK/CH, so funnel events are sent
unconditionally and Google's gate decides. No branch of ours can be wrong.
Events fire once per player per stage, *after* the guard — a refused screen is
never counted.

**The landing's suspect cards are not buttons.** Tapping one would bypass the
briefing, which is the single thing the gate exists to prevent. The landing says
*there is a household*; the suspects screen is where you question it.

## 6. Unresolved

**The culprit's name.** `david` — "Mr. David Adeyemi" — is a Nigerian name in an
English country-house case. It came from reconciling `investigations.json`, and
the brief fixed the premise and the five people, so I did not rename him. It
reads oddly. It sits in the accusation text, the closing summary and the share
copy. **This still needs your decision.**

**Old routes still answer 200 on the live site.** The redirects are correct and
in `render.yaml`, but Render only applies a rule where **no file exists** — and
the previous deploy's files are still on the server. This needs a **"Clear build
cache & deploy"** in the Render dashboard; I have no access to it. Until then
production has both products live at once. **This is the highest-priority
outstanding item and it is not a code problem.**

**`validate:browser` fails at baseline** — documented before this work began and
unchanged by it.

**Screens at 1280px** are correct but lean: the case column is capped at 720px
and the page does not use the extra width for anything. That is a design
decision, not a defect, but it is the one place the product looks like a phone
game stretched rather than a page designed for a desk.
