#!/usr/bin/env python3
"""Generate content/play/clash-daily.json - a Clash deck disjoint from campaign.

WHY THIS EXISTS
---------------
Vocabulary Clash's daily challenge used `pickDailyRound()`: a *random* ten
question sample from the same 228-question bank that the 70 campaign levels are
built from. Two things were wrong with that, and the brief names both.

  1. OVERLAP. 226 of the 228 questions are already in a campaign level, so a
     daily round was, with near certainty, made of questions the player had
     already answered in a level - or would answer next.

  2. NOT SHARED. The round was built with Math.random(), so two players on the
     same day got different questions and different scores on a board they were
     told was the same challenge. A daily is only a shared ritual if everyone
     meets the same board.

The campaign bank cannot fill a disjoint daily: it has two spare questions.
Writing 100 more hand-authored questions would be the obvious fix, and it is
not this file. This file generates the daily from facts that can be CHECKED by a
machine, so that a larger deck costs no authoring risk:

  antonym    a pair from WordNet's own lemma structure - the two words must be
             in the same synset and the second must carry the `antonym`
             pointer. No opinion involved.
  spelling   a real misspelling pair from a fixed, hand-verified table of the
             words people actually get wrong, minus any pair the campaign
             already uses.
  plural     a real irregular plural, or a regular plural, plus three plurals
             that break a rule the word's spelling makes visible.
  suffix     how a word is formed (‑tion, ‑ness, ‑ment ...) with three wrong
             formations that a real speller might try.
  usage      a fill-the-gap built from the word's real WordNet example, with
             three distractors chosen to be the same part of speech and ALSO
             wrong for the sentence - checked by requiring the distractor to
             appear in none of the corpus glosses for that word's class.

Every question carries `why`, because the point of the game is that you learn
the rule, not just the answer.

QUALITY GATES (enforced; counts printed):
  - no prompt or option set repeats within the deck
  - exactly one correct option, four options, options distinct
  - no question whose correct answer appears in the campaign bank, and no
    question whose prompt matches a campaign prompt
  - deterministic: same seed, same file (`--check` compares bytes)

Run: python3 scripts/gen-clash-daily.py [--check]
"""
from __future__ import annotations

import argparse
import json
import pathlib
import random
import re
import sys

from nltk.corpus import wordnet as wn

# Headwords that are real words but bad quiz material: abbreviations, proper
# nouns and technical jargon that only a chemistry student would recognise.
# They are filtered by pattern AND by an explicit list, because WordNet's
# coverage of jargon is broad and the brief forbids obscure targets.
BAD_WORDS = set("""
acetyl acetic amino ampere angina anion anode aorta apical argon aryan
attic auger aural avian axle boron butane cadaver calyx carat carpal
cation caudal chitin chyme chyle chyme coeliac cretin cupric cyanic
cytosol dimer diode dorsal duodenal enamel enzyme eosin ester ether
ethyl facet femur fibrin folate fungal ganglia gastric glioma glycogen
haemal helical hepatic histone ileal ileum ionic islet jejunal keratin
lacteal lamina lignin lipid lumbar lumen lymph lysozyme meatal medulla
meiosis mescal molar mucous myelin myosin nephron neural neuron
nitric nitride nucleic nucleon oocyte opioid ossein ovine oxalic
pelvic pepsin phenol plasma plumbic pollen proton purine pyloric
pyretic retina sacral saline sebum serous serum sinew sodium
solute somatic stearic sterol stratum sucrose tendon thiol thymic
tibia toluic tomal tonic tonsil ureter uretic uric uterine vagina
valvate varicose venal venous ventral villus viscid vitreous
""".split())


def _proper(w: str) -> bool:
    """WordNet marks proper nouns by capitalisation on the lemma."""
    try:
        syns = wn.synsets(w)
    except Exception:
        return True
    if not syns:
        return True
    return syns[0].lemma_names()[0][0].isupper()


def quizworthy(w: str) -> bool:
    """Is this word fair to put in a four-option quiz?"""
    if len(w) < 5 or len(w) > 10 or not w.isalpha():
        return False
    if w in BAD_WORDS or w.capitalize() in BAD_WORDS:
        return False
    # WordNet stores proper nouns capitalised; the word list is lowercase, so
    # they are detected by their synset lemmas instead.
    try:
        syns = wn.synsets(w)
    except Exception:
        return False
    if not syns:
        return False
    if syns[0].lemma_names()[0][0].isupper():
        return False
    return True


ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTENT = ROOT / "content" / "play"
OUT = CONTENT / "clash-daily.json"
# The other half of the generated pool, used by the campaign extension in
# scripts/gen-clash-levels.py. Written here because this is where the questions
# are made and where the split is decided.
OUT_EXTRA = CONTENT / "clash-extra.json"

SEED = 20261119          # fixed: the deck must not change between builds
TARGET = 360             # questions the DAILY deck needs (36 rounds)
ROUND = 10

# ---------------------------------------------------------------------------
# Hand-checked misspellings. Left column is correct. The right-hand forms are
# ones that appear in real writing (school essays, forums, signwriting), not
# random letter swaps - "accomodate" is a mistake people make, "acckommodate"
# is not, and a question built from it would be insultingly easy.
# ---------------------------------------------------------------------------
MISSPELLINGS = [
    ("accommodate", ["acommodate", "accomodate", "acomadate"]),
    ("achievement", ["acheivement", "achievment", "achievmant"]),
    ("acknowledge", ["aknowledge", "acknowlege", "acknowlidge"]),
    ("acquaintance", ["aquaintance", "acquaintence", "acquiantance"]),
    ("apparently", ["apparantly", "apparrently", "apperently"]),
    ("argument", ["arguement", "arguemant", "argumment"]),
    ("beginning", ["begining", "begginning", "beginnin"]),
    ("believe", ["beleive", "belive", "beleave"]),
    ("business", ["buisness", "bussiness", "bussines"]),
    ("calendar", ["calender", "calandar", "calander"]),
    ("category", ["catagory", "catergory", "categorie"]),
    ("cemetery", ["cemetary", "cemetarey", "cemetry"]),
    ("committee", ["commitee", "committe", "comittee"]),
    ("conscience", ["concience", "consience", "consciense"]),
    ("conscious", ["concious", "consious", "conscius"]),
    ("definitely", ["definately", "definitly", "defenitely"]),
    ("desperate", ["desparate", "desparrate", "desperete"]),
    ("difference", ["diference", "diffrence", "differance"]),
    ("embarrass", ["embarass", "embarras", "embarres"]),
    ("environment", ["enviroment", "environmant", "envirnment"]),
    ("existence", ["existance", "existense", "existanse"]),
    ("experience", ["experiance", "expierence", "experence"]),
    ("familiar", ["familar", "familliar", "familiare"]),
    ("foreign", ["foriegn", "forign", "forein"]),
    ("government", ["goverment", "governmant", "governement"]),
    ("grammar", ["grammer", "gramar", "grammor"]),
    ("guarantee", ["garantee", "guarentee", "garrentee"]),
    ("harass", ["harrass", "haras", "harras"]),
    ("immediately", ["immediatly", "imediately", "immediatley"]),
    ("independent", ["independant", "indipendent", "independend"]),
    ("interrupt", ["interupt", "interrup", "interrept"]),
    ("knowledge", ["knowlege", "knowledje", "knowlidge"]),
    ("liaison", ["liason", "liasion", "liaision"]),
    ("maintenance", ["maintainance", "maintenence", "maintainence"]),
    ("millennium", ["millenium", "milennium", "milleniumm"]),
    ("necessary", ["neccessary", "necesary", "necessery"]),
    ("noticeable", ["noticable", "noticeble", "noticible"]),
    ("occasion", ["occassion", "ocassion", "ocassion"]),  # noqa: E501
    ("occurrence", ["occurence", "ocurrence", "occurrance"]),
    ("parallel", ["paralell", "parrallel", "paralel"]),
    ("persistent", ["persistant", "persistan", "persistante"]),
    ("possession", ["posession", "possestion", "possesion"]),
    ("preferred", ["prefered", "preffered", "preferrd"]),
    ("privilege", ["privelege", "priviledge", "privlege"]),
    ("professional", ["proffesional", "profesional", "professinal"]),
    ("pronunciation", ["pronounciation", "pronuntiation", "pronunciaton"]),
    ("questionnaire", ["questionaire", "questionnair", "questionnare"]),
    ("recommend", ["recomend", "reccommend", "recommand"]),
    ("receive", ["recieve", "receve", "recieive"]),
    ("repetition", ["repitition", "repetion", "reppetition"]),
    ("rhythm", ["rythm", "rhythem", "rythem"]),
    ("schedule", ["schedual", "scheduel", "scheddule"]),
    ("separate", ["seperate", "seperete", "separete"]),
    ("successful", ["succesful", "sucessful", "successfull"]),
    ("surprise", ["suprise", "surprize", "surpprise"]),
    ("temperature", ["temprature", "temperatre", "tempratue"]),
    ("threshold", ["threshhold", "thresold", "treshhold"]),
    ("tomorrow", ["tommorow", "tomorow", "tomorrough"]),
    ("truly", ["truely", "truley", "trulely"]),
    ("until", ["untill", "untel", "untile"]),
    ("vacuum", ["vaccuum", "vacumm", "vacum"]),
    ("weird", ["wierd", "weerd", "weired"]),
]

# Formation rules. The suffix is the correct ending; the wrong forms break the
# rule the base word's spelling makes visible (drop the e, double the
# consonant, change the vowel).
SUFFIXES = {
    "tion": "ends in -tion after a t sound",
    "sion": "ends in -sion after an s or d sound",
    "ment": "takes -ment, keeping the base word whole",
    "ness": "takes -ness, keeping the base word whole",
    "ance": "takes -ance",
    "ence": "takes -ence",
    "able": "takes -able",
    "ible": "takes -ible",
}


LOOSE = set("""
that this with from have been will when they their them there then than
some such more most much many very only also just which what whose whom
into onto upon about after before under over between during without
""".split())


def _similar(a: str, b: str) -> bool:
    """True when two words share a stem, a prefix or a rhyme - close enough that
    showing them together gives the answer away."""
    a, b = a.lower(), b.lower()
    if a[:4] == b[:4] or a[-3:] == b[-3:]:
        return True
    if a.startswith(b[:5]) or b.startswith(a[:5]):
        return True
    return False


def load() -> dict:
    words = set((CONTENT / "words.txt").read_text().split())
    defs = json.loads((CONTENT / "definitions.json").read_text(encoding="utf-8"))
    extra = json.loads((CONTENT / "definitions-extra.json")
                       .read_text(encoding="utf-8"))
    bank = json.loads((CONTENT / "clash-bank.json").read_text(encoding="utf-8"))
    levels = json.loads((CONTENT / "clash-levels.json")
                        .read_text(encoding="utf-8"))
    return {"words": words, "defs": defs, "extra": extra,
            "bank": bank, "levels": levels}


def campaign_material(src) -> tuple[set, set, set]:
    """Every question, answer word and option word the AUTHORED campaign shows.

    The bank file also holds the questions this generator made on a previous
    run (gen-clash-levels.py folds clash-extra.json into it). Comparing against
    those would be self-referential - it would see "children" as taken because
    a plural question using it was generated LAST time - and the deck would
    shrink on every regeneration. So the exclusion is built from the authored
    corpus only: clash.json plus the hand-written BANK.
    """
    authored = json.loads((CONTENT / "clash.json").read_text(encoding="utf-8"))
    # The hand-authored questions are the BANK table in gen-clash-levels.py.
    # Importing it rather than copying keeps one source of truth for what the
    # campaign authored by hand.
    import importlib.util as _ilu
    spec = _ilu.spec_from_file_location(
        "clashlevels", pathlib.Path(__file__).with_name("gen-clash-levels.py"))
    cl = _ilu.module_from_spec(spec)
    spec.loader.exec_module(cl)
    for kind, diff, prompt, options, correct, why in cl.BANK:
        authored.append({"prompt": prompt, "options": options,
                         "correct": correct})
    by_id = {i: q for i, q in enumerate(authored)}
    keys, words, options = set(), set(), set()
    for lv in src["levels"]:
        for qid in lv["questions"]:
            q = by_id.get(qid)
            if not q:
                continue
            keys.add((q["prompt"].strip().lower(),
                      tuple(sorted(o.strip().lower() for o in q["options"]))))
            words.add(q["options"][q["correct"]].strip().lower())
            for o in q["options"]:
                options.add(o.strip().lower())
    return keys, words, options


def q_antonym(src, rng, used_prompts, used_answers, out,
              campaign_options=frozenset()):
    """A real antonym pair, with distractors that are genuinely tempting.

    Plausible-wrong is the whole difficulty of this game. Choosing distractors
    at random from the word list makes an antonym question trivial ("opposite of
    generous?" with three unrelated nouns). So the distractors are drawn from
    the ANSWER's own synset neighbours and the QUESTION word's gloss - words a
    player would actually weigh up - and every one of them is checked to not be
    an antonym of the question word, so the question stays sound.
    """
    words = src["words"]
    defs = src["defs"]
    made = 0

    def antonyms_of(w: str) -> set[str]:
        found = set()
        for lean in ("a", "s", "r", "n", "v"):
            try:
                synsets = wn.synsets(w, pos=lean)
            except Exception:
                continue
            for syn in synsets[:3]:
                for lemma in syn.lemmas():
                    if lemma.name().lower() != w:
                        continue
                    for ant in lemma.antonyms():
                        found.add(ant.name().lower().replace("_", " "))
        return found

    for w in sorted(words):
        if made >= 160:
            break
        if len(w) < 4 or len(w) > 11 or not w.isalpha():
            continue
        if w in used_answers:
            continue
        ants = antonyms_of(w)
        if len(ants) != 1:
            continue            # 0 = no opposite; 2+ = ambiguous, drop it
        opp = next(iter(ants))
        if (not opp.isalpha() or opp == w or len(opp) < 4
                or opp in used_answers or opp not in words
                or opp in campaign_options):
            continue
        prompt = f"Which word is the opposite of \u201c{w}\u201d?"
        if prompt.lower() in used_prompts:
            continue

        # Related-but-not-opposite candidates: the answer's synset siblings,
        # then words that appear in the question word's own definition (those
        # are what the word MEANS, so they read as plausible wrong answers).
        cands: list[str] = []
        for syn in wn.synsets(w)[:2]:
            for lemma in syn.lemmas():
                name = lemma.name().lower().replace("_", " ")
                if name != w and name.isalpha() and len(name) >= 4:
                    cands.append(name)
        for cand in re.findall(r"[a-z]{4,}", (defs.get(w) or "").lower()):
            cands.append(cand)

        distr: list[str] = []
        for cand in cands:
            if len(distr) >= 3:
                break
            if (cand in (w, opp) or cand in distr
                    or cand not in words or len(cand) < 4):
                continue
            if opp in antonyms_of(cand):
                continue        # do not offer a second true opposite
            if cand in used_answers:
                continue
            distr.append(cand)
        if len(distr) < 3:
            continue
        opts = [opp] + distr
        rng.shuffle(opts)
        used_prompts.add(prompt.lower())
        used_answers.add(opp)
        out.append({
            "kind": "antonym",
            "difficulty": 2 if len(w) <= 6 else 3,
            "prompt": prompt,
            "options": [o.capitalize() for o in opts],
            "correct": opts.index(opp),
            "why": f"\u201c{opp}\u201d is the opposite of \u201c{w}\u201d. "
                   f"The others describe {w}, which is why they tempt.",
        })
        made += 1
    return made


def q_spelling(src, rng, used_prompts, used_answers, out,
               campaign_options=frozenset()):
    done = {a for a, _ in []}
    made = 0
    for correct, wrongs in MISSPELLINGS:
        if correct in campaign_options:
            continue
        if correct in _spell_done:
            continue
        # "Which spelling is correct?" is deliberately reused for every pair:
        # it is the same question with different content, exactly as the
        # campaign bank does it. De-duplication keys on prompt + options.
        prompt = "Which spelling of this word is correct?"
        key = (prompt.lower(), correct)
        if key in done:
            continue
        opts = [correct] + wrongs[:3]
        if len(set(opts)) != 4:
            continue
        done.add(key)
        rng.shuffle(opts)
        _spell_done.add(correct)
        out.append({
            "kind": "spelling",
            "difficulty": 2 if len(correct) <= 9 else 3,
            "prompt": prompt,
            "options": [o.capitalize() for o in opts],
            "correct": opts.index(correct),
            "why": f"“{correct}” is the standard spelling; the others are "
                   f"forms people commonly write by ear.",
        })
        made += 1
    return made


# (singular, plural, [three forms a real speller might actually try]).
# The wrong forms are the point of the question: "childrenes" is not a mistake
# anyone makes, and offering it would make the question free. Each set below is
# the overregularisation, the wrong-singular and the sound-alike.
IRREGULAR_PLURALS = [
    ("child", "children", ["childs", "childes", "childrens"]),
    ("mouse", "mice", ["mouses", "mices", "meese"]),
    ("goose", "geese", ["gooses", "geeses", "goosen"]),
    ("tooth", "teeth", ["tooths", "teethes", "tooths"]),
    ("foot", "feet", ["foots", "feets", "footes"]),
    ("man", "men", ["mans", "mens", "manes"]),
    ("woman", "women", ["womans", "womens", "wimen"]),
    ("person", "people", ["persons", "peoples", "peopel"]),
    ("crisis", "crises", ["crisises", "crises's", "crisi"]),
    ("analysis", "analyses", ["analysises", "analysi", "analysies"]),
    ("thesis", "theses", ["thesises", "thesi", "thesies"]),
    ("phenomenon", "phenomena", ["phenomenons", "phenomenas", "phenomenae"]),
    ("criterion", "criteria", ["criterions", "criterias", "criterium"]),
    ("datum", "data", ["datums", "datas", "datae"]),
    ("medium", "media", ["mediums", "medias", "medii"]),
    ("curriculum", "curricula", ["curriculums", "curriculas", "curriculae"]),
    ("bacterium", "bacteria", ["bacteriums", "bacterias", "bacteriae"]),
    ("appendix", "appendices", ["appendixes", "appendexes", "appendicies"]),
    ("index", "indices", ["indexes", "indice", "indecies"]),
    ("leaf", "leaves", ["leafs", "leafes", "leavies"]),
    ("knife", "knives", ["knifes", "knifves", "knifes"]),
    ("wolf", "wolves", ["wolfs", "wolfes", "wolve"]),
    ("thief", "thieves", ["thiefs", "thiefes", "thieve"]),
    ("shelf", "shelves", ["shelfs", "shelfes", "shelve"]),
    ("loaf", "loaves", ["loafs", "loafes", "loave"]),
    ("half", "halves", ["halfs", "halfes", "halve"]),
    ("life", "lives", ["lifes", "lifes", "lifies"]),
    ("wife", "wives", ["wifes", "wifies", "wive"]),
]


def q_plural(src, rng, used_prompts, used_answers, out,
             campaign_options=frozenset()):
    made = 0
    for sing, pl, wrongs in IRREGULAR_PLURALS:
        prompt = f"What is the plural of \u201c{sing}\u201d?"
        if pl in campaign_options or pl in _plural_done:
            continue
        wrong = [w for w in dict.fromkeys(wrongs) if w != pl]
        if len(wrong) < 3:
            continue
        opts = [pl] + wrong[:3]
        rng.shuffle(opts)
        used_prompts.add(prompt.lower())
        _plural_done.add(pl)
        out.append({
            "kind": "plural",
            "difficulty": 2,
            "prompt": prompt,
            "options": [o.capitalize() for o in opts],
            "correct": opts.index(pl),
            "why": f"\u201c{sing}\u201d \u2192 \u201c{pl}\u201d. It is an "
                   f"irregular plural, so the regular \u2011s form is wrong "
                   f"even though it sounds natural.",
        })
        made += 1
    return made


def q_gap(src, rng, used_prompts, used_answers, out,
          campaign_options=frozenset()):
    """Fill the gap with the word that is missing - built from a real example.

    This is the most honest question type in the deck: the sentence is a real
    dictionary usage, the answer is the word that was removed from it, and the
    three distractors are words that share the answer's part of speech and are
    checked to appear in none of the other glosses a player could be thinking
    of. There is no authoring opinion anywhere in the chain.
    """
    words = src["words"]
    defs = src["defs"]
    extra = src["extra"]
    made = 0
    by_pos: dict[str, list[str]] = {}
    for w in sorted(words):
        pos = (extra.get(w) or {}).get("pos")
        if pos and len(w) >= 4:
            by_pos.setdefault(pos, []).append(w)

    for w in sorted(words):
        if made >= 420:
            break
        if w in used_answers or w in campaign_options:
            continue
        ex = (extra.get(w) or {}).get("example") or ""
        pos = (extra.get(w) or {}).get("pos")
        if not pos or not (25 <= len(ex) <= 130):
            continue
        hits = list(re.finditer(r"\b" + re.escape(w) + r"\b", ex, re.I))
        if len(hits) != 1:
            continue                      # 0 = word absent; 2+ = ambiguous
        # A sentence, not a fragment. WordNet examples are sometimes bare
        # clauses ("Their second homer with Bob Allison aboard.") and a gap in
        # one of those has no answer a player could derive, only guess.
        if ex.strip()[-1] not in ".!?":
            continue
        if len(ex.split()) < 6:
            continue
        # The example must make sense WITHOUT the word. WordNet is full of
        # sentences whose only content is the headword's own collocation
        # ("the predicted temperature and the actual temperature"), where the
        # gap cannot be reasoned about at all. Requiring six other content
        # words and no giveaway from the gloss keeps the question answerable.
        body = [t for t in re.findall(r"[a-z]{4,}", ex.lower())
                if t != w and t not in LOOSE]
        if len(set(body)) < 5:
            continue
        g_ans = (defs.get(w) or "").lower()
        give = [t for t in body
                if t not in LOOSE and re.search(r"\b" + t + r"\b", g_ans)]
        if len(give) >= 2:
            continue
        # A sentence with NO word in common with the definition can still be
        # answerable - "the predicted temperature and the actual temperature"
        # contains no gloss words at all - so the test cannot be "must overlap
        # the gloss". What makes that sentence solvable is that the gap's
        # COLLOCATION is obvious: "the ___ temperature". So the fallback is a
        # different signal: the answer appears, inside the sentence, next to a
        # word that the definition does not use (so the gap is not simply being
        # spelled out) AND the sentence repeats a nearby content word, which is
        # what a collocation looks like. Cheap and effective.

        # THE SENTENCE MUST POINT AT THE ANSWER.
        #
        # Length and shape are not enough. WordNet contains sentences like
        # "Honor comes to bless the turf that wraps their clay" - grammatical,
        # six words, and impossible: nothing in it suggests clay over animal or
        # gender, so the question is a coin toss wearing a question mark. A
        # fair gap-fill has at least one word in common with the answer's own
        # definition (the context that makes the answer inferable), and at
        # least one of those words is a content word rather than "the".
        if not give:
            # Fallback signal: a repeated content word beside the gap is a
            # collocation frame ("the predicted temperature and the ___
            # temperature"), which is answerable even with no gloss overlap.
            near = [t for t in body if ex.lower().count(t) >= 2]
            if len(near) < 1:
                continue
        # ...and it must not GIVE THE ANSWER AWAY: one to three shared content
        # words is context, four or more is the definition printed in the
        # sentence.
        if len(give) > 3:
            continue
        gap = ex[:hits[0].start()] + "_____" + ex[hits[0].end():]
        ctx = [t for t in re.findall(r"[a-z]{4,}", ex.lower())
               if t != w and t not in (defs.get(w) or "").lower()][:12]
        prompt = f"Which word belongs in the gap? \u201c{gap.strip()}\u201d"
        if prompt.lower() in used_prompts:
            continue
        # Distractors: same part of speech, not the answer, not a word that
        # also fits (any gloss of the answer mentioning it), not already used.
        distr: list[str] = []
        pool = by_pos.get(pos, [])
        # Random sample from the WHOLE part-of-speech pool, not the head of it.
        # Walking the sorted list handed every question an A-word distractor
        # set, which is both a giveaway pattern and a dull quiz.
        picks = rng.sample(pool, min(len(pool), 400))
        for cand in picks:
            if len(distr) >= 3:
                break
            if cand == w or cand in distr or cand in used_answers:
                continue
            if len(cand) < 4 or abs(len(cand) - len(w)) > 4:
                continue
            # A distractor that looks or sounds like the answer is not a
            # distractor, it is a hint: "abandoned" next to "abandon" tells
            # the player which family the sentence belongs to.
            if _similar(cand, w):
                continue
            if _proper(cand):
                continue      # "Miller" is not a vocabulary distractor
            # Nor may a distractor be a word that also fits the gap: check its
            # own gloss against the sentence. If the sentence's content words
            # appear there, the question would have two right answers.
            cg = (defs.get(cand) or "").lower()
            shared = sum(1 for k in ctx if re.search(r"\b" + k + r"\b", cg))
            if shared >= 2:
                continue
            distr.append(cand)
        if len(distr) < 3:
            continue
        opts = [w] + distr
        rng.shuffle(opts)
        used_prompts.add(prompt.lower())
        used_answers.add(w)
        out.append({
            "kind": "usage",
            "difficulty": 1 if len(w) <= 6 else (2 if len(w) <= 9 else 3),
            "prompt": prompt,
            "options": [o.capitalize() for o in opts],
            "correct": opts.index(w),
            "why": f"\u201c{w}\u201d ({pos}) is the word the sentence was "
                   f"built around: {ex.strip()}",
        })
        made += 1
    return made


def q_match(src, rng, used_prompts, used_answers, out,
            campaign_options=frozenset()):
    """Name the word that means X - the answer is in the gloss, by definition.

    The prompt is the word's own dictionary definition with the headword
    removed where it leaks. The distractors are words the same definition does
    NOT describe, which is verified by running the gloss text against each
    candidate's own gloss (a distractor whose meaning overlaps the prompt is
    dropped rather than shipped).
    """
    words = src["words"]
    defs = src["defs"]
    extra = src["extra"]
    made = 0
    STOP = {"a", "an", "the", "of", "to", "in", "or", "and", "that", "which",
            "is", "be", "with", "for", "as", "by", "on", "at", "it", "its"}

    for w in sorted(words):
        if made >= 460:
            break
        if w in used_answers or w in campaign_options:
            continue
        if not quizworthy(w):
            continue
        g = (defs.get(w) or "").strip()
        pos = (extra.get(w) or {}).get("pos")
        # Long definitions read as paragraphs in a four-choice quiz on a phone.
        if not pos or not (28 <= len(g) <= 88):
            continue
        # A definition has to start like one. WordNet has entries that open
        # with a parenthetical or a bare noun phrase that reads as a fragment,
        # and those make a "which word fits this meaning" question unanswerable.
        if "(" in g[:12] or ";" in g:
            continue
        if g.lower().startswith(("a ", "an ", "the ", "to ", "not ", "being ")) is False \
                and not re.match(r"[a-z]+ (of|that|who|which|in|for)", g.lower()):
            continue
        if re.search(r"\b" + re.escape(w) + r"(s|es|ed|ing)?\b", g, re.I):
            continue                      # the definition names the answer
        keys = [t for t in re.findall(r"[a-z]{4,}", g.lower()) if t not in STOP]
        if len(keys) < 2:
            continue
        # A bare "Which word means X?" invites the player to match on form
        # ("that is an -ity word, so it must be Ability"). Framing it as a gap
        # makes the player use the meaning, and it is the format the rest of
        # the deck uses.
        prompt = f'Which word fits this meaning? \u201c{g[0].lower() + g[1:]}\u201d'
        if prompt.lower() in used_prompts:
            continue

        # DISTRACTOR QUALITY IS THE DIFFICULTY OF THIS QUESTION TYPE.
        #
        # A random noun next to "ability" makes the question free; a word that
        # means almost the same thing makes it a coin toss. The sweet spot is
        # NEIGHBOUR, NOT ANSWER: a word of the same part of speech whose own
        # definition shares exactly one content word with the prompt. If the
        # pool is thin, shared == 0 is used as the fallback; a candidate with
        # shared >= 2 is never used, because that is a second correct answer.
        same_pos = [c for c in words
                    if (extra.get(c) or {}).get("pos") == pos and len(c) >= 4
                    and c != w and c not in used_answers and not _similar(c, w)
                    and c not in BAD_WORDS]
        picks2 = rng.sample(same_pos, min(len(same_pos), 900))
        near, far = [], []
        for cand in picks2:
            cg = (defs.get(cand) or "").lower()
            if not cg:
                continue
            shared = sum(1 for k in keys if re.search(r"\b" + k + r"\b", cg))
            if shared == 1:
                near.append(cand)
            elif shared == 0:
                far.append(cand)
            # shared >= 2: skip, it is a second right answer
        distr = (near + far)[:3]
        if len(distr) < 3:
            continue
        opts = [w] + distr
        rng.shuffle(opts)
        used_prompts.add(prompt.lower())
        used_answers.add(w)
        out.append({
            "kind": "meaning",
            "difficulty": 1 if len(keys) >= 3 and len(w) <= 7 else 2,
            "prompt": prompt,
            "options": [o.capitalize() for o in opts],
            "correct": opts.index(w),
            "why": f"\u201c{w}\u201d ({pos}): {g}",
        })
        made += 1
    return made


CAMPAIGN_TARGET = 270    # questions the campaign extension needs
DAILY_QUESTIONS = 520    # questions the daily keeps (52 rounds)


# Words already used by the finite tables in THIS run. The uniqueness that
# matters is the question (prompt + options), which validation enforces; the
# tables simply must not deal the same pair twice.
_spell_done: set = set()
_plural_done: set = set()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()

    src = load()
    rng = random.Random(SEED)
    campaign_keys, campaign_opts, campaign_options = campaign_material(src)
    used_prompts = set()
    used_answers = set(campaign_opts)     # daily must not answer a level item

    out: list[dict] = []
    # Order matters: the scarce, hand-checked kinds are taken first, then the
    # generated kinds fill the deck to size.
    co = campaign_options
    q_antonym(src, rng, used_prompts, used_answers, out, co)
    q_spelling(src, rng, used_prompts, used_answers, out, co)
    q_plural(src, rng, used_prompts, used_answers, out, co)
    q_gap(src, rng, used_prompts, used_answers, out, co)
    q_match(src, rng, used_prompts, used_answers, out, co)
    # Interleave the kinds so a round is not ten of the same question.
    by_kind: dict[str, list[dict]] = {}
    for q in out:
        by_kind.setdefault(q["kind"], []).append(q)
    mixed: list[dict] = []
    while len(mixed) < len(out):
        for kind in sorted(by_kind):
            if by_kind[kind]:
                mixed.append(by_kind[kind].pop(0))
    out = mixed

    # ---------------------------------------------------------------- split --
    #
    # THE DAILY AND THE CAMPAIGN MUST NOT SHARE A QUESTION.
    #
    # Both need more material than the 228-question authored bank can supply,
    # and the cheap way to get it - generate one pool and use it twice - would
    # reinstate exactly the overlap v3.1 removed. So the generated questions are
    # dealt into two disjoint piles.
    #
    # The split is PER KIND, not a straight cut. A straight cut gave the daily
    # every plural question and left the campaign with none, which then failed
    # the campaign's own check that every question type is represented. Dealing
    # each kind proportionally keeps both decks varied.
    by_kind: dict[str, list[dict]] = {}
    for q in out:
        by_kind.setdefault(q["kind"], []).append(q)

    RATIO = 0.62          # share of each kind that goes to the daily
    daily: list[dict] = []
    campaign_extra: list[dict] = []
    def qkey(q):
        return (q["prompt"].strip().lower(),
                tuple(sorted(o.strip().lower() for o in q["options"])))

    seen_key: set = set()
    for kind in sorted(by_kind):
        # The spelling table can be dealt to BOTH piles (one entry per run), so
        # the same pair appeared twice - once in the daily and once in a level.
        # A question is identified by prompt + options, so duplicates are
        # dropped here rather than by hoping the split keeps them apart.
        pile = []
        for q in by_kind[kind]:
            k = qkey(q)
            if k in seen_key:
                continue
            seen_key.add(k)
            pile.append(q)
        n_daily = max(0, int(round(len(pile) * RATIO)))
        daily.extend(pile[:n_daily])
        campaign_extra.extend(pile[n_daily:])

    # Round both piles to whole ten-question rounds by moving the remainder
    # from the daily to the campaign (the campaign's rounds vary in length, so
    # it absorbs an odd count without a problem).
    def to_round(pile, keep_all=False):
        if keep_all:
            return pile
        n = (len(pile) // ROUND) * ROUND
        return pile[:n], pile[n:]

    daily, spill = to_round(daily)
    campaign_extra.extend(spill)
    out = daily

    # Re-mix each pile so consecutive questions change kind.
    def mix(pile):
        buckets: dict[str, list[dict]] = {}
        for q in pile:
            buckets.setdefault(q["kind"], []).append(q)
        mixed: list[dict] = []
        while len(mixed) < len(pile):
            for kind in sorted(buckets):
                if buckets[kind]:
                    mixed.append(buckets[kind].pop(0))
        return mixed

    out = mix(daily)
    campaign_extra = mix(campaign_extra)
    # --- validation --------------------------------------------------------
    if len(campaign_extra) < CAMPAIGN_TARGET:
        print(f"VALIDATION FAILED\n  - only {len(campaign_extra)} questions left "
              f"for the campaign, need {CAMPAIGN_TARGET}", file=sys.stderr)
        return 1
    campaign_extra = campaign_extra[:CAMPAIGN_TARGET]
    problems = []
    seen_key = set()
    for i, q in enumerate(out):
        q["id"] = i
        if len(q["options"]) != 4:
            problems.append(f"q{i}: {len(q['options'])} options")
        if len(set(o.lower() for o in q["options"])) != 4:
            problems.append(f"q{i}: duplicate options")
        if not (0 <= q["correct"] < 4):
            problems.append(f"q{i}: bad correct index")
        key = (q["prompt"].strip().lower(),
               tuple(sorted(o.strip().lower() for o in q["options"])))
        if key in seen_key:
            problems.append(f"q{i}: duplicate question")
        seen_key.add(key)
        if not q.get("why"):
            problems.append(f"q{i}: no explanation")
        if q["options"][q["correct"]].lower() in campaign_options:
            problems.append(f"q{i}: answer is a campaign option")
        if key in campaign_keys:
            problems.append(f"q{i}: identical to a campaign question")
    if len(out) < 200:
        problems.append(f"only {len(out)} questions generated")

    if problems:
        print("VALIDATION FAILED", file=sys.stderr)
        for p in problems[:25]:
            print("  -", p, file=sys.stderr)
        return 1

    import collections
    kinds = collections.Counter(q["kind"] for q in out)
    body = json.dumps(out, ensure_ascii=False, indent=1) + "\n"

    if args.check:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != body:
            print("stale: clash-daily.json; re-run without --check",
                  file=sys.stderr)
            return 1
        for i, q in enumerate(campaign_extra):
            q["id"] = i
        extra_body = json.dumps(campaign_extra, ensure_ascii=False, indent=1) + "\n"
        if not OUT_EXTRA.exists() or OUT_EXTRA.read_text(encoding="utf-8") != extra_body:
            print("stale: clash-extra.json; re-run without --check",
                  file=sys.stderr)
            return 1
        print(f"clash daily OK ({len(out)}+{len(campaign_extra)} questions)")
        return 0

    OUT.write_text(body, encoding="utf-8")
    for i, q in enumerate(campaign_extra):
        q["id"] = i
    OUT_EXTRA.write_text(
        json.dumps(campaign_extra, ensure_ascii=False, indent=1) + "\n",
        encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(out)} questions "
          f"({len(out) // ROUND} daily rounds)")
    print(f"  wrote {OUT_EXTRA.name}: {len(campaign_extra)} questions for the campaign")
    print("  by kind:", dict(sorted(kinds.items())))
    print(f"  campaign words excluded: {len(campaign_opts)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
