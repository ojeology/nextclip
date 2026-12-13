# Wrong-accusation, cooldown and AdSense — audit before implementation

Read from source at `9162693`, not from any earlier specification.

## 1. What already exists

| Area | State |
|---|---|
| `content/play/cases.json` | 3 cases. 5/4/4 suspects. Every puzzle list and evidence text frozen. |
| Verdict engine | `judge(sid)` in `assets/play-case.js`. Correct → `show('close')`. Wrong → `showVerdictWrong()`. |
| Wrong verdict today | A **veil overlay** (`.cd-veil` + `.cd-stamp-bad`), not a screen. Says "NOT THIS ONE", prints `solution.whyNot[sid]`, one button back to the board. |
| Repeat accusations | **Unlimited, immediate, no cooldown.** `rec.wrongVerdicts` counts them. No lockout. |
| Confirmation step | **None.** Pressing SUBMIT THE VERDICT judges immediately. A mis-tap is a lost attempt. |
| Storage | `localStorage` key `bryme.case.v1`, schema `v:1`, per-case records. Versioned loader with per-field sanitising and clamping — the right place to add a cooldown field. |
| Analytics | `track(name, params)` → `window.BRYME.track` (existing GA4). Non-PII. |
| Evidence explanations | `solution.whyNot` exists for **all 10 innocents across all 3 cases**. No culprit is ever in it. |
| Persistence limits | `localStorage` only. No accounts, no backend. Survives reload, tab close and browser restart; does **not** survive cleared site data, and never syncs across devices. |

## 2. Ads — the requirement cannot be satisfied as written

This is the one part of the brief I cannot implement, and the reason is in the
config rather than in my choices.

- `site.config.json` → `adsense.nativeSlotId` is **`""`**. The AdSense band in
  `scripts/inject-ads.py` renders **only** when that field is filled:
  *"adsense native band - fallback; renders only if nativeSlotId is filled"*.
- `site.config.json` → Adsterra note: **"owner decision 2026-10-03, after the
  AdSense rejection"**. Adsterra is the primary network because AdSense turned
  the site down. There is **no approved AdSense ad unit** to place.
- `public/play/word-detective/index.html` carries **no ad markup at all** — not
  AdSense, not Adsterra. The game page is deliberately ad-free today.
- The site CSP is `script-src 'self' https:` with no `unsafe-inline`, so a unit
  cannot be injected inline either.

So placing an AdSense unit on the wrong-verdict screen would mean either
inventing a slot ID (forbidden — it would render nothing, or worse, a real
empty `<ins>` that looks broken), or changing publisher configuration without
approval (also forbidden), or **fabricating a placeholder that pretends to be
an ad** (explicitly forbidden by §9).

**Decision: no ad is added. The reason is reported instead of worked around**,
which is exactly the fallback §9 asks for: *"If the page is considered
insufficient in content or otherwise unsuitable, report the issue instead of
forcing an ad into it."*

Two further reasons the screen is a poor ad surface even once a slot exists:
it is a **transient error state** a player passes through in seconds, and
showing an ad at the moment a player is told they are wrong is the most
annoying possible placement. My recommendation is to leave the game ad-free
and revisit only if the owner buys a slot and decides the game should carry
ads at all.

## 3. A fairness defect this audit found — needs a decision

§4 says: *"Do not automatically describe every suspect as having a perfect
alibi"* and *"distinguish between evidence that eliminates a suspect and
evidence that merely fails to establish guilt."*

**Case 001, Mrs Eleanor Blackwood, currently gets both wrong.** She is the
case's one suspect whose alibi is genuinely unconfirmed — *"Alone upstairs.
Nobody can confirm it."* — and her rejection text claims the opposite of that:

> "The **tray removes her from the house** — upstairs from eight, never came
> down, heard the shouting through a door."

The evidence does not support that. Card `d039` records only her **own account**
("Mrs Blackwood was upstairs with a migraine from eight until the shouting and
never came down") — no witness, no corroboration. Meanwhile card `d012` says
the codicil **"left everything to his wife"**, so the case's own evidence gives
her the strongest financial motive in the file, and `d039`'s own weight calls
her *"one of the two people with a reason to be in that study tonight."*

The real elimination is a different and better one: **only one person carries
a tray.** A woman upstairs cannot have carried two glasses into the study at a
quarter to nine, and the second glass is the case. That argument is sound,
already in the evidence, and it is honest — she is not cleared by an alibi,
she is cleared by access to the means.

She also should not be described as *"wanting a man dead"*; the file supports
a motive, not a wish.

Fixing this is a **copy change to `solution.whyNot.eleanor` and to `d039`/`d012`
wording only** — no culprit, no puzzle, no answer, no difficulty moves. Cases
002 and 003 are clean: every innocent there is eliminable on a hard fact
(no key, at the far table, sailed with passengers, morning till, and so on),
and none is described as having a perfect alibi.

**I have not made this change yet.** It is a change to a shipped, live mystery,
so it needs a yes.

## 4. What I will build

1. A **dedicated `wrong` screen** replacing the veil — heading, portrait, the
   grounded explanation, a plain conclusion, RETURN TO INVESTIGATION, and a
   cooldown block. No ad.
2. **Evidence-grounded copy** for all 10 innocents, reviewed one by one and
   split so the screen can show *what the evidence says* separately from *what
   that means*. `check-cases.py` gains rules: every innocent has one; the
   culprit never does; the copy never names the culprit; no alibi may be called
   corroborated when the suspect's own `alibi` field says nobody can confirm it.
3. **Persisted 120 s cooldown**, per case, stored as an expiry timestamp in
   `bryme.case.v1` (`stats.cd`, schema `v:2`). Derived from the clock on every
   render, so reload, navigation and browser restart all preserve it. One
   interval, cleared on every screen change. A correct accusation never sets it.
   The cooldown **never hides evidence** — the board stays fully usable.
4. **Confirmation step** before judging, so a mis-tap cannot cost an attempt.
5. **Analytics** for the seven named events, using the existing `track()`.

## 5. Testing

Deterministic: the cooldown clock is read through a single `now()` seam the
tests can control, so no scenario waits two real minutes. The suite covers the
20 numbered requirements, including that reload and re-entry preserve the
timer, that expiry unlocks without a refresh, and that progress and evidence
survive a wrong accusation.
