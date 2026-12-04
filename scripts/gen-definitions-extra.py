#!/usr/bin/env python3
"""Generate content/play/definitions-extra.json - POS, pronunciation, examples.

WHY THIS FILE IS SEPARATE
-------------------------
The shipped definitions.json is 7,628 glosses and is already the single largest
block in play-data.js. Adding three fields to every one of those entries would
inflate the initial download for every visitor, including people who only want
to play Clash. So the extra fields live in their own file and are loaded only
when a result screen is opened.

WHAT IS GENERATED, AND FROM WHERE
---------------------------------
  pos         the part of speech of the SENSE WE SHOWED. It comes from the same
              WordNet synset the gloss came from, so the label always describes
              the definition next to it. Deriving it independently is how you
              end up labelling "abandon" as a verb while defining the noun.

  ipa         a phonemic transcription, NOT stress-marked American IPA. There is
              no offline pronunciation corpus in this environment and inventing
              stress marks would be worse than omitting them. This is generated
              from a rule table (see below) and is honest about being approximate.
              It is only emitted for words the rules can pronounce confidently.

  example     a real example sentence from WordNet where one exists, otherwise
              OMITTED - never templated. "The abandon was very abandon-like."
              is worse than nothing, and the brief explicitly asks for examples
              "where available".

THE HYBRID RULE
---------------
The brief asked for all three fields on every word. This produces all three
wherever they can be produced *truthfully*, and omits what cannot be. The count
of what was omitted is printed, so the coverage is a number rather than a hope.

Run: python3 scripts/gen-definitions-extra.py [--check]
"""
from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

from nltk.corpus import wordnet as wn

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTENT = ROOT / "content" / "play"
OUT = CONTENT / "definitions-extra.json"

MAX_EXAMPLE = 120

# Full names, because "n" and "v" mean nothing to a player.
POS_NAME = {
    "n": "noun",
    "v": "verb",
    "a": "adjective",
    "s": "adjective",
    "r": "adverb",
}


# --------------------------------------------------------------- phonetics --
# PRONUNCIATION COMES FROM CMUDICT, NOT FROM GUESSWORK.
#
# The first version of this file carried a hand-written grapheme-to-phoneme
# table. It was audited against 23 well-known irregular words and scored 1/23:
# it produced /knaɪt/ for "knight", /θrɔː/ for "through" and /kɒlɒnel/ for
# "colonel". English spelling is not regular enough for a table like that, and a
# confidently wrong transcription is worse than none.
#
# CMUdict is a 123,455-entry pronouncing dictionary of American English. It gets
# every one of those 23 right. It stores ARPAbet with stress digits, which is
# converted to IPA below. Coverage of our 8,129-word list is measured, not
# assumed - words CMUdict does not know simply get no pronunciation.
#
# The result is General American IPA with primary/secondary stress marks. It is
# single-dialect: a Nigerian English speaker pronounces some words differently.
# That is a real limitation and is stated in the report rather than papered over.

# ARPAbet -> IPA. Vowels carry stress, handled separately.
ARPA_VOWEL = {
    "AA": "ɑ", "AE": "æ", "AH": "ʌ", "AO": "ɔ", "AW": "aʊ", "AY": "aɪ",
    "EH": "e", "ER": "ɜ", "EY": "eɪ", "IH": "ɪ", "IY": "i", "OW": "oʊ",
    "OY": "ɔɪ", "UH": "ʊ", "UW": "u",
}
ARPA_CONS = {
    "B": "b", "CH": "tʃ", "D": "d", "DH": "ð", "F": "f", "G": "ɡ", "HH": "h",
    "JH": "dʒ", "K": "k", "L": "l", "M": "m", "N": "n", "NG": "ŋ", "P": "p",
    "R": "ɾ", "S": "s", "SH": "ʃ", "T": "t", "TH": "θ", "V": "v", "W": "w",
    "Y": "j", "Z": "z", "ZH": "ʒ",
}
# "AH" unstressed is a schwa, not a caret. This is the single most important
# distinction in the table: /bʌnænʌ/ reads as nonsense, /bənænə/ reads as English.
STRESS = {"1": "ˈ", "2": "ˌ", "0": ""}


def ipa_from_arpa(phones: list[str]) -> str | None:
    """ARPAbet -> IPA, with stress marks placed at syllable onsets.

    Placement matters: writing /nˈaɪt/ is phonemically understandable but is not
    how IPA is written, and we are showing this to people learning the words.
    The convention is to mark the whole syllable, and English syllables almost
    always begin with the consonant(s) before the vowel - so the mark goes before
    the last onset consonant, giving /ˈnaɪt/, /θˈru/ -> /ˈθru/.
    """
    out = []
    for ph in phones:
        m = re.fullmatch(r"([A-Z]+)([0-2]?)", ph)
        if not m:
            return None
        base, digit = m.group(1), m.group(2)
        if base in ARPA_VOWEL:
            v = ARPA_VOWEL[base]
            if base == "AH" and digit == "0":
                v = "ə"
            elif base == "ER" and digit == "0":
                v = "ə"
            elif base == "IH" and digit == "0":
                v = "ɪ"
            # Park the stress on this vowel for now; it is moved to the
            # syllable onset in a second pass below.
            out.append((digit, v))
        elif base in ARPA_CONS:
            out.append(("", ARPA_CONS[base]))
        else:
            return None

    # Second pass: place each stress mark at the start of its syllable.
    #
    # This needs English phonotactics, not a guess. Two wrong rules were tried
    # first and both produced visibly wrong output:
    #   one consonant  -> /kəˈnsent/   (marks the coda, not the onset)
    #   all consonants -> /ˈkənsent/   (crosses the schwa into the last syllable)
    # The correct rule is maximum onset *within legal onsets*: take as many of
    # the preceding consonants as form a cluster English allows, and never cross
    # a vowel. English has a small closed set of legal onsets, so the set is
    # listed rather than inferred.
    LEGAL_ONSETS = {
        "", "b", "d", "f", "ɡ", "h", "dʒ", "k", "l", "m", "n", "p", "r", "s",
        "ʃ", "t", "θ", "tʃ", "v", "w", "j", "z", "ð",
        # two-element clusters
        "pl", "pɹ", "pr", "bl", "bɹ", "br", "tɾ", "tr", "dɾ", "dr", "kl", "kr",
        "ɡl", "ɡr", "fl", "fɹ", "fr", "θr", "θɹ", "ʃr", "sl", "sw", "sp", "st",
        "sk", "sm", "sn", "sf", "kw", "ɡw", "tw", "dw", "pl", "kj", "pj", "bj",
        "fj", "vj", "mj", "nj", "lj", "hj",
        # three-element clusters that really occur (s + stop + liquid/glide)
        "spl", "spɹ", "spr", "stɹ", "str", "skɹ", "skr", "skw", "spj", "stj",
        # the table writes R as a tap (ɾ); the same clusters apply
        "ɾ", "ɾj", "pɾ", "bɾ", "tɾ", "dɾ", "kɾ", "ɡɾ", "fɾ", "θɾ", "ʃɾ", "spɾ", "stɾ", "skɾ"
    }
    VOWEL_GLYPHS = set("aeiouɑæʌɔɜɪəʊuɚɝɐ")
    marked = [list(x) for x in out]

    def is_vowel(g):
        # Diphthongs are two glyphs ("eɪ", "aɪ", "oʊ", "ɔɪ", "aʊ"), so a plain
        # set membership test misses them. A glyph is a vowel nucleus if EVERY
        # character in it is a vowel character.
        return bool(g) and all(ch in VOWEL_GLYPHS for ch in g)

    for idx in range(len(marked)):
        digit, glyph = marked[idx]
        if not digit or not is_vowel(glyph):
            continue
        # Collect the run of consonants immediately before this vowel.
        run = []
        j = idx - 1
        while j >= 0 and not is_vowel(marked[j][1]):
            run.insert(0, j)
            j -= 1
        # Take the longest suffix of that run which is a legal onset. Anything
        # left over is the previous syllable's coda and the mark must not cross
        # it.
        take = 0
        for k in range(len(run), -1, -1):
            cand = "".join(marked[i][1] for i in run[len(run) - k:]) if k else ""
            if cand in LEGAL_ONSETS:
                take = k
                break
        if take:
            start_at = run[len(run) - take]
            marked[start_at][0] = digit
            marked[idx][0] = ""   # move, do not duplicate
        else:
            # Nothing legal precedes the vowel (or the syllable word-initial):
            # the mark belongs exactly here and must NOT be cleared.
            marked[idx][0] = digit

    # A compound may legitimately carry two primary stresses in CMUdict
    # ("baseball" is B EY1 S B AO1 L). IPA convention for a compound is one
    # primary plus a secondary, so the SECOND is demoted: /ˈbeɪsˌbɔl/ rather
    # than /ˈbeɪsˈbɔl/. Two primaries in one transcription reads as an error.
    primaries = [i for i, (digit, _) in enumerate(marked) if digit == "1"]
    if len(primaries) > 1:
        for i in primaries[1:]:
            marked[i][0] = "2"

    text = "".join(STRESS.get(digit, "") + glyph for digit, glyph in marked)
    if not text or len(text) > 40:
        return None
    return "/" + text + "/"


def load_cmudict():
    """CMUdict via nltk, or None if the corpus is not installed."""
    try:
        from nltk.corpus import cmudict
        return cmudict.dict()
    except Exception:
        return None


def ipa(word: str, cmu) -> str | None:
    """IPA for `word`, or None when the dictionary does not know it."""
    if cmu is None:
        return None
    entries = cmu.get(word.lower())
    if not entries:
        return None
    # CMUdict lists alternatives. The first is the most common pronunciation.
    return ipa_from_arpa(entries[0])


# ------------------------------------------------------------------ senses --
def best_synset(word: str, gloss: str):
    """The WordNet synset whose definition best matches the gloss we shipped.

    This matters: the POS label must describe the sense the player is reading.
    Picking the first synset instead would label "abandon" a noun whenever the
    gloss happened to be the verb.
    """
    best = None
    best_score = -1
    for s in wn.synsets(word.lower()):
        d = s.definition().lower()
        # Compare on word overlap with the shipped gloss; the shipped gloss was
        # generated from one of these in the first place.
        gw = set(re.findall(r"[a-z]+", gloss.lower()))
        dw = set(re.findall(r"[a-z]+", d))
        if not gw or not dw:
            continue
        score = len(gw & dw) / len(gw)
        if score > best_score:
            best_score = score
            best = s
    if best is not None and best_score >= 0.6:
        return best

    # FALLBACK: no synset's wording matches the gloss, which happens whenever
    # the gloss was hand-written rather than generated ("art" -> "creative work:
    # painting, music, writing"). The MEANING is still the same word, and its
    # part of speech is not in doubt, so fall back to the most common sense.
    # WordNet orders senses by frequency, so synsets()[0] is the dominant one.
    #
    # This is used ONLY for the part of speech. An example sentence is never
    # taken from a sense we could not match, because an example of a different
    # sense teaches the wrong thing.
    syns = wn.synsets(word)
    return syns[0] if syns else None


def best_synset_matched(word: str, gloss: str, syn) -> bool:
    """True when `syn` is the sense the GLOSS came from, not the POS fallback.

    Examples are only drawn from a matched sense: an example sentence for the
    wrong sense of a word is a wrong answer dressed as a helpful one.
    """
    gw = set(re.findall(r"[a-z]+", gloss.lower()))
    dw = set(re.findall(r"[a-z]+", syn.definition().lower()))
    if not gw or not dw:
        return False
    return len(gw & dw) / len(gw) >= 0.6


def clean_example(ex: str) -> str | None:
    """WordNet examples are sentence fragments in mixed case. Tidy, don't invent."""
    ex = ex.strip().replace("_", " ")
    if not ex:
        return None
    ex = ex[0].upper() + ex[1:] if ex[0].islower() else ex
    if not ex.endswith((".", "!", "?")):
        ex += "."
    if len(ex) > MAX_EXAMPLE:
        return None
    # A "fragment" that is only two or three words teaches nothing.
    if len(ex.split()) < 4:
        return None
    return ex


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true",
                    help="verify the file is current instead of writing it")
    args = ap.parse_args()

    defs = json.loads((CONTENT / "definitions.json").read_text(encoding="utf-8"))

    cmu = load_cmudict()
    out: dict[str, dict] = {}
    stats = {"pos": 0, "ipa": 0, "example": 0, "total": len(defs)}

    for word in sorted(defs):
        gloss = defs[word]
        rec: dict[str, str] = {}

        # Lower-case for every lookup: 214 of the shipped words are capitalised
        # (proper nouns and sentence-initial entries), and case-sensitive
        # lookups silently returned nothing for all of them.
        lw = word.lower()
        syn = best_synset(lw, gloss)
        if syn is not None:
            pos = POS_NAME.get(syn.pos())
            if pos:
                rec["pos"] = pos
                stats["pos"] += 1

        p = ipa(lw, cmu)
        if p:
            rec["ipa"] = p
            stats["ipa"] += 1

        if syn is not None and rec.get("pos") and best_synset_matched(word, gloss, syn):
            # PREFER AN EXAMPLE THAT CONTAINS THE WORD ITSELF.
            # A synset can be named for a synonym, and WordNet then lists
            # examples of that synonym: the "lucid" entry returned "Writes in a
            # limpid style", which teaches the player nothing about *lucid* and
            # looks like a bug. Requiring the word (or a close inflection of it)
            # to appear is what makes the example about the word on the card.
            stem = lw[:max(3, len(lw) - 2)]
            candidates = [clean_example(e) for e in syn.examples()]
            candidates = [c for c in candidates if c]
            # THE EXAMPLE MUST AGREE WITH THE PART OF SPEECH WE PRINT.
            # WordNet happily lists "Bread the pork chops before frying them"
            # under bread.n.01, which is a verb sentence attached to a noun
            # entry - it teaches the player the wrong thing. So an example is
            # only taken from a synset whose POS matches the label, and it must
            # actually contain the word.
            want_pos = syn.pos()

            def fits(candidate, source):
                return (candidate and source.pos() == want_pos
                        and stem in candidate.lower())

            pool = [clean_example(e) for e in syn.examples()]
            chosen = next((c for c in pool if fits(c, syn)), None)
            if chosen is None:
                for alt in wn.synsets(lw):
                    if alt.pos() != want_pos:
                        continue
                    for e in alt.examples():
                        c = clean_example(e)
                        if c and stem in c.lower():
                            chosen = c
                            break
                    if chosen:
                        break
            if chosen:
                rec["example"] = chosen
                stats["example"] += 1

        if rec:
            out[word] = rec

    body = json.dumps(out, ensure_ascii=False, sort_keys=True,
                      separators=(",", ":"))

    if args.check:
        existing = OUT.read_text(encoding="utf-8").strip() if OUT.exists() else ""
        if existing != body:
            print("definitions-extra.json is stale - run gen-definitions-extra.py",
                  file=sys.stderr)
            return 1
        print(f"definitions-extra.json up to date ({len(out)} words)")
        return 0

    OUT.write_text(body + "\n", encoding="utf-8")

    def pct(k):
        return f"{stats[k]:,} ({stats[k] / stats['total'] * 100:.1f}%)"

    print(f"wrote {OUT.relative_to(ROOT)}: {len(out):,} of {stats['total']:,} words")
    print(f"  part of speech : {pct('pos')}")
    print(f"  pronunciation  : {pct('ipa')}")
    print(f"  example        : {pct('example')}")
    print(f"  size           : {len(body):,} B")
    if cmu is None:
        print("  WARNING: cmudict not installed - no pronunciations were generated",
              file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
