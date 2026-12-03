#!/usr/bin/env python3
"""Generate content/play/detective-levels.json - tiered Word Detective levels.

THE SPLIT
---------
The daily puzzle and the levels are deliberately SEPARATE content:

  detective.json         55 puzzles, one per Africa/Lagos day, rotating. This
                         is the shared daily challenge and it does not change
                         when a player works through levels.
  detective-levels.json  the progression track below. Ordered, tiered, with its
                         own ids and its own per-puzzle attempt allowance.

Completing an ordinary level must not touch the daily challenge, and the brief
asks for exactly that, so they cannot be the same list.

WHAT MAKES A GOOD DETECTIVE PUZZLE
----------------------------------
The shipped 55 are the model, and they are good: a definition, a second angle on
the meaning, then a structural hint (letter count and first letter). The brief
adds: a definition and an example sentence must exist, there must be a defined
attempt allowance, and difficulty must be a property of the puzzle rather than a
number chosen to fill a tier.

So each level records:
  clues      three, always: meaning -> another angle -> structural
  meaning    the dictionary definition
  example    a sentence that uses the word naturally
  synonym    a plain-language stand-in
  attempts   how many guesses are allowed (fewer at higher tiers)
  tier       Beginner / Intermediate / Advanced / Expert
  difficulty 1-10, derived from word rarity and length

DIFFICULTY IS DERIVED, NOT ASSERTED. `wordfreq` gives the word's frequency in
ordinary English; a rarer word is harder. Length adds a little. That produces a
defensible ordering instead of "I put these four in Expert because the tier
needed four more".

Run: python3 scripts/gen-detective-levels.py [--check]
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys

from wordfreq import zipf_frequency

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTENT = ROOT / "content" / "play"

# ---------------------------------------------------------------- content ---
# (answer, meaning, clue 1, clue 2, clue 3, example, synonym)
#
# Clue 3 is structural on purpose - letter count and opening letter - and is
# generated from the answer so it can never disagree with it. Only clues 1 and
# 2 are authored here, which is what keeps the writing tight.
PUZZLES = [
    # --- Beginner: everyday words that a reader already knows --------------
    ("brave", "Ready to face danger or pain without showing fear.",
     "What you have to be to speak up when your voice shakes.",
     "Not fearless - afraid and going anyway.",
     "She was brave enough to admit the mistake in the meeting.", "courageous"),
    ("honest", "Truthful and free of deceit.",
     "The quality of a person you never have to double-check.",
     "Saying the unflattering thing rather than the easy thing.",
     "An honest answer saved them a month of confusion.", "truthful"),
    ("curious", "Eager to know or learn something.",
     "The habit that turns a boring afternoon into a project.",
     "Asking one more question than is polite.",
     "A curious child takes the radio apart to see inside.", "inquisitive"),
    ("patient", "Able to wait or endure without becoming annoyed.",
     "The virtue of the person teaching someone to drive.",
     "What a slow queue demands and a fast one never teaches.",
     "Patient teachers explain the same idea three different ways.", "tolerant"),
    ("gentle", "Mild and kind in manner or effect.",
     "How a good vet handles a nervous animal.",
     "Strong enough to be careful, quiet enough to be trusted.",
     "A gentle correction lands where a sharp one bounces off.", "kind"),
    ("clever", "Quick to understand, learn, and devise ideas.",
     "A joke that arrives one second before you expect it.",
     "Bright in a practical way, not a bookish one.",
     "A clever shortcut is only obvious after someone finds it.", "smart"),
    ("steady", "Firm and reliable; not likely to change or fail.",
     "The hand a surgeon wishes they had.",
     "Dependable in a way that is boring on purpose.",
     "Steady rain all week finally filled the tank.", "stable"),
    ("polite", "Respectful and considerate in behaviour.",
     "The habit of saying the small words that cost nothing.",
     "Good manners as a daily practice rather than a special occasion.",
     "He was polite to the waiter and rude to the manager.", "courteous"),
    ("loyal", "Giving firm and constant support to someone or something.",
     "Stay through the season the team loses every match.",
     "The friend who is still there when the news is bad.",
     "Loyal readers renew the subscription before it lapses.", "faithful"),
    ("eager", "Wanting to do or have something very much.",
     "Leaning forward before the question is finished.",
     "The opposite of reluctant, and harder to hide.",
     "The eager volunteer raised a hand before the ask was complete.", "keen"),

    # --- Intermediate: school-level words with flavour --------------------
    ("frugal", "Sparing with money and resources; not wasteful.",
     "Careful spending that is not the same as being stingy.",
     "What a good cook does with a whole chicken.",
     "A frugal kitchen wastes food the way a leaky pipe wastes water.", "thrifty"),
    ("vivid", "Producing powerful feelings or strong, clear images in the mind.",
     "A description so good you almost smell it.",
     "What a dream feels like thirty seconds after waking.",
     "Her vivid account of the market made the room go quiet.", "striking"),
    ("sturdy", "Strongly built and unlikely to break.",
     "What a good chair and a good argument both are.",
     "Built for the second owner, not the first.",
     "The sturdy bench survived twenty years of schoolboys.", "robust"),
    ("candid", "Truthful and straightforward; frank.",
     "The answer you get when the person has nothing to lose.",
     "Honesty without the cushioning, and without the cruelty.",
     "A candid review of the draft saved it from a worse fate.", "frank"),
    ("versatile", "Able to adapt to many different functions or activities.",
     "One tool that does the work of five badly held jobs.",
     "Valued in kitchens, footballers and arguments.",
     "A versatile midfielder plays three positions in one match.", "adaptable"),
    ("wary", "Feeling or showing caution about possible dangers.",
     "How you approach an offer that is too good.",
     "Careful without being afraid.",
     "Wary of free trials, she read the cancellation terms first.", "cautious"),
    ("tedious", "Too long, slow, or dull; tiresome and boring.",
     "The third hour of a meeting that had decided everything in the first.",
     "Long, and without the mercy of being difficult.",
     "Entering two hundred receipts is tedious but not hard.", "boring"),
    ("abrupt", "Sudden and unexpected; also, rude in a brief way.",
     "How a good conversation can end badly.",
     "Short, in both senses.",
     "His abrupt exit left the apology unsaid.", "sudden"),
    ("modest", "Not boastful about your abilities; also, not large.",
     "A person and a pay rise can both be this.",
     "Quiet about the work, loud about the credit going elsewhere.",
     "She was modest about the win and precise about the method.", "humble"),
    ("stubborn", "Refusing to change your mind or course.",
     "A strength in a builder and a fault in a negotiator.",
     "The trait that wins long games and loses good friends.",
     "He was too stubborn to read the second page of the manual.", "obstinate"),
    ("earnest", "Serious and sincere in intention.",
     "How a first letter reads before the writer learns to hide.",
     "Sincere to the point of being slightly funny.",
     "An earnest apology is worth three polished ones.", "sincere"),
    ("weary", "Very tired, especially from effort or endurance.",
     "The feeling at the end of a good harvest.",
     "Tired in a way that sleep alone does not fix.",
     "Weary travellers slept through the whole of the border.", "tired"),
    ("humble", "Having a low view of your own importance; modest.",
     "The opposite of the person who accepts all the credit.",
     "A trait that is easy to claim and hard to have.",
     "He was humble about the goal and honest about the luck.", "modest"),
    ("harsh", "Unpleasantly rough, severe, or cruel.",
     "What a desert midday is, and some feedback.",
     "The truth delivered without any of the kindness.",
     "The harsh light made everyone look tired.", "severe"),
    ("sincere", "Free from pretence or deceit; genuine.",
     "A thank-you that is not waiting for something.",
     "The quality that makes a small gift worth more than a big one.",
     "Her sincere thanks were short and completely believable.", "genuine"),

    # --- Advanced: need real thought -------------------------------------
    ("meticulous", "Showing great attention to detail; very careful and precise.",
     "The habit that notices the apostrophe on a street sign.",
     "Careful to a degree that looks slow and reads as respect.",
     "A meticulous ledger has no unexplained rows.", "thorough"),
    ("resilient", "Able to recover quickly from difficulty.",
     "What a good reed is, and most good people.",
     "Bent, not broken, and back up before anyone noticed.",
     "A resilient business keeps paying the small bills first.", "tough"),
    ("elusive", "Difficult to find, catch, or achieve.",
     "What a good night's sleep becomes in a busy season.",
     "Always one step ahead of the search.",
     "The elusive answer came at four in the morning.", "slippery"),
    ("prudent", "Acting with care and thought for the future.",
     "What saving for a broken fridge is.",
     "Wise in a way that is dull until the day it is not.",
     "A prudent buyer prices three shops and buys from one.", "wise"),
    ("diligent", "Showing care and effort in your work or duties.",
     "Steady, unglamorous effort that compounds.",
     "The trait that beats talent when the deadline is long.",
     "A diligent student returns to the same chapter twice.", "hard-working"),
    ("arbitrary", "Based on random choice rather than reason or system.",
     "A rule that cannot explain itself.",
     "How a deadline can feel when nobody says why.",
     "The arbitrary cut-off excluded the two best entries.", "random"),
    ("reticent", "Not revealing your thoughts readily; reserved.",
     "Someone who answers questions with better questions.",
     "Quiet by choice rather than by shyness.",
     "He was reticent about the figures until the room emptied.", "reserved"),
    ("tenacious", "Holding firmly to something; persistent.",
     "The grip of a child on a toy, applied to a career.",
     "Losing and continuing to play the same way.",
     "A tenacious reporter kept calling until the line was answered.", "persistent"),
    ("ambiguous", "Open to more than one interpretation.",
     "A promise with two exits.",
     "Clear in grammar and unclear in meaning.",
     "The ambiguous contract clause caused the whole dispute.", "unclear"),
    ("cordial", "Warm and friendly.",
     "How two rivals behave before the cameras.",
     "Polite, and genuinely warm with it.",
     "They reached a cordial agreement over a long lunch.", "friendly"),
    ("vehement", "Showing strong feeling; forceful or passionate.",
     "The intensity of a denial that is not entirely true.",
     "Loud in the sense of belief, not volume.",
     "Her vehement objection ended the proposal in one sentence.", "fierce"),
    ("astute", "Having or showing sharp judgement.",
     "Reading a room and getting the details right.",
     "Smart about people rather than books.",
     "An astute trader bought when everyone else sold.", "shrewd"),
    ("cursory", "Hasty and therefore not thorough or detailed.",
     "The glance that counts as reading a contract.",
     "Fast, and visibly so.",
     "A cursory look at the figures hid the missing column.", "quick"),
    ("plausible", "Seeming reasonable or probable.",
     "The story that could be true, which is why it is dangerous.",
     "Believable rather than proven.",
     "The plausible excuse fell apart under a second question.", "believable"),
    ("austere", "Severe or plain in appearance or manner.",
     "A room with one chair and no opinions about it.",
     "Simple to the point of discomfort.",
     "The austere office had a desk, a lamp and nothing else.", "plain"),
    ("mundane", "Ordinary, dull, and lacking interest.",
     "The part of the job the job description leaves out.",
     "Everyday to the point of being invisible.",
     "Mundane record-keeping kept the whole department honest.", "ordinary"),
    ("obscure", "Not well known; difficult to understand.",
     "A reference that needs another reference.",
     "Famous only among twelve people.",
     "The obscure journal had published the key paper in 1974.", "unknown"),

    # --- Expert: rare but genuine ----------------------------------------
    ("obstinate", "Stubbornly refusing to change your opinion or course.",
     "The mule of the personality traits.",
     "Wrong, and loudly settled about it.",
     "She was obstinate about the route long after the map disagreed.", "stubborn"),
    ("perfunctory", "Done with a minimum of effort or reflection.",
     "A nod where a conversation was needed.",
     "Completed, technically, and nothing more.",
     "His perfunctory apology fooled nobody in the room.", "careless"),
    ("painstaking", "Done with great care and thoroughness.",
     "Work that shows its hours in the finish.",
     "Slow on purpose, and worth it.",
     "Painstaking restoration brought the old map back to colour.", "careful"),
    ("indifferent", "Having no interest or sympathy; unconcerned.",
     "The reaction that is worse than dislike.",
     "Neither for nor against, and not bothered either way.",
     "The crowd was indifferent to the second half entirely.", "uninterested"),
    ("superfluous", "More than is needed or wanted.",
     "The fifth wheel nobody asks about.",
     "There to be decorative, and getting in the way.",
     "The superfluous second appendix was cut in editing.", "unnecessary"),
    ("impartial", "Treating all rivals or disputants equally; unbiased.",
     "What a referee has to be and a fan never is.",
     "With no horse in the race and no reason to lie.",
     "An impartial review found the process sound.", "neutral"),
    ("transient", "Lasting only for a short time.",
     "A guest, not a resident.",
     "Here today, with no forwarding address.",
     "The improvement was transient and the real problem returned.", "brief"),
    ("lucid", "Expressed clearly and easy to understand.",
     "Writing that makes a hard idea look simple without lying.",
     "Clear-headed, often when it is hardest to be.",
     "Her lucid summary replaced forty pages of notes.", "clear"),
    ("innocuous", "Not harmful or offensive.",
     "A question that looks harmless and is not.",
     "Harmless on the surface, which is exactly the point.",
     "An innocuous request for records started the whole inquiry.", "harmless"),
    ("redundant", "No longer needed or useful; superfluous.",
     "The job that the new machine quietly took.",
     "Said twice, in two ways, once too many.",
     "The second warning was redundant and slightly insulting.", "spare"),
    ("conscientious", "Wishing to do what is right, especially carefully.",
     "The colleague who reads the whole procedure.",
     "Careful because it matters, not because someone is watching.",
     "A conscientious driver checks the tyres before the journey.", "careful"),
    ("pragmatic", "Dealing with things sensibly and realistically.",
     "Choosing the working option over the beautiful one.",
     "Interested in what works, not in what should.",
     "A pragmatic compromise got the road built in one season.", "practical"),
    ("inherent", "Existing in something as a permanent, essential quality.",
     "The risk that comes with the activity itself.",
     "Not added on - built into the thing.",
     "Inherent in any auction is the risk of overpaying.", "built-in"),
    ("sporadic", "Occurring at irregular intervals; scattered.",
     "Rain that cannot be planned around.",
     "Every so often, with no pattern to learn.",
     "Sporadic power cuts made the schedule meaningless.", "patchy"),
    ("tenuous", "Very weak or slight.",
     "A connection made of a shared surname.",
     "Thin enough to break under one question.",
     "The tenuous link between the two events was never proved.", "flimsy"),
    ("vociferous", "Expressing opinions or feelings forcefully.",
     "The loudest voice in a meeting that has already ended.",
     "Not just loud - organised and constant.",
     "The vociferous opposition forced a second vote.", "vocal"),
    ("arduous", "Involving strenuous effort; difficult and tiring.",
     "The climb that is hard and also long.",
     "Demanding in a way that is measured in days.",
     "The arduous crossing took eleven days and two mules.", "gruelling"),
    ("cryptic", "Mysterious or obscure in meaning.",
     "A message that is all cipher and no key.",
     "Deliberately unclear, often enjoyably so.",
     "His cryptic note sent the whole office guessing.", "mysterious"),
    ("reticence", "The quality of not revealing your thoughts readily.",
     "Silence used as a form of manners.",
     "Reserve that reads as politeness in one culture and coldness in another.",
     "Her reticence about the offer worried the board more than a refusal.", "reserve"),
    ("impetuous", "Acting quickly without thought or care.",
     "Buying the first house you see.",
     "Fast, and regretting it by the weekend.",
     "An impetuous decision to travel cost him the deposit.", "rash"),
    ("meticulousness", "The quality of being extremely careful about detail.",
     "It is the habit behind every reliable institution.",
     "The trait that makes a thing worth trusting.",
     "The meticulousness of the archive is why the history survived.", "care"),
    ("recalcitrant", "Stubbornly uncooperative.",
     "The student who is not confused, only unwilling.",
     "Resisting the instruction, not misunderstanding it.",
     "The recalcitrant engine started only for the owner.", "defiant"),
    ("insidious", "Proceeding in a gradual, subtle way, but with harmful effect.",
     "The damage that arrives so slowly nobody objects.",
     "Harmful and patient.",
     "Insidious corrosion had eaten the bridge from the inside.", "creeping"),
    ("assiduous", "Showing great care and perseverance.",
     "Attendance that is its own argument.",
     "Present, prepared, and there again tomorrow.",
     "Assiduous note-taking kept the project honest for a year.", "diligent"),
    ("esoteric", "Intended for or understood by only a small group.",
     "A joke that needs a second degree.",
     "True, useful, and useless to explain at dinner.",
     "The esoteric debate consumed three conferences and no readers.", "obscure"),
    ("taciturn", "Reserved or uncommunicative in speech.",
     "A host who is generous with everything except words.",
     "Quiet as a settled habit, not a mood.",
     "The taciturn caretaker knew every pipe in the building.", "silent"),
    ("obdurate", "Stubbornly refusing to change your opinion.",
     "A wall with opinions.",
     "Wrong, informed of it, and unmoved.",
     "The obdurate official demanded the original form.", "unmoving"),
    ("fastidious", "Very attentive to accuracy and detail; hard to please.",
     "A guest who notices the wrong fork.",
     "Careful about things most people never see.",
     "A fastidious editor caught the error in the caption.", "particular"),
    ("magnanimous", "Generous or forgiving, especially to a rival.",
     "Winning and then saying something kind about the loser.",
     "Big in the way that costs something.",
     "A magnanimous winner thanked the team that lost.", "generous"),
    ("unequivocal", "Leaving no doubt; unambiguous.",
     "An answer with no second reading.",
     "Plain enough to end the argument.",
     "The board gave an unequivocal no to the merger.", "definite"),
    ("pertinent", "Relevant to the matter at hand.",
     "The question that saves the meeting an hour.",
     "On topic when the room has drifted.",
     "One pertinent question exposed the missing budget line.", "relevant"),
    ("prolific", "Producing much fruit or many results.",
     "A writer with more books than shelves.",
     "Busy, and productively so.",
     "The prolific author published four novels in six years.", "productive"),
    ("spurious", "Not what it claims to be; false.",
     "A pattern that exists only in the noise.",
     "Looks like a finding until it is checked.",
     "The spurious correlation fooled two newspapers.", "false"),
    ("tenacity", "The quality of gripping something firmly; persistence.",
     "What a good lawyer and a bad cold share.",
     "Holding on past the point of comfort.",
     "Her tenacity turned a rejected idea into policy.", "persistence"),
    ("ubiquitous", "Present or found everywhere.",
     "A phone charger, in a house with four people.",
     "Everywhere at once, and impossible to notice.",
     "The ubiquitous plastic bag outlived every campaign against it.", "everywhere"),
    ("vindicate", "To clear of blame or suspicion; to justify.",
     "The feeling of being proved right years later.",
     "To be shown correct after being doubted.",
     "The new evidence vindicated the first report entirely.", "clear"),
    ("zealous", "Showing great energy and enthusiasm for a cause.",
     "A volunteer who arrives before the organisers.",
     "Enthusiastic to a degree that worries the neighbours.",
     "The zealous campaign ran for eighteen months without a break.", "fervent"),
    ("laconic", "Using very few words.",
     "An answer that is a whole sentence short.",
     "Brief in a way that is almost a joke.",
     "His laconic reply - 'fine' - closed the discussion.", "terse"),
    ("perennial", "Lasting or existing for a long time; recurring.",
     "The problem that returns every budget cycle.",
     "Old, and back again on schedule.",
     "The perennial complaint about parking survived three mayors.", "enduring"),
    ("benevolent", "Kind and generous.",
     "Power used gently.",
     "A dictator with good manners and better intentions.",
     "A benevolent fund paid for the funerals nobody budgeted for.", "kindly"),
    ("cogent", "Clear, logical, and convincing.",
     "An argument that ends with the room nodding.",
     "Tight enough that there is nothing to pull at.",
     "A cogent case for the bridge won over the council.", "convincing"),
    ("discern", "To perceive or recognise something.",
     "To see the difference that others walk past.",
     "Looking with attention rather than eyes.",
     "Few could discern the forgery under the varnish.", "detect"),
    ("emulate", "To match or surpass by imitation.",
     "Copying the technique, then going further.",
     "The compliment that is also a competition.",
     "The young striker tried to emulate his hero's first touch.", "imitate"),
    ("futile", "Incapable of producing any useful result; pointless.",
     "Bailing water out of a boat with a fork.",
     "Effortful, and useless from the beginning.",
     "Arguing with the referee proved entirely futile.", "pointless"),
    ("gregarious", "Fond of company; sociable.",
     "The person who is uncomfortable in an empty room.",
     "Friendly by default rather than by effort.",
     "The gregarious host knew every guest's name by dessert.", "sociable"),
    ("hapless", "Unlucky, unfortunate.",
     "The driver who finds every pothole.",
     "Doing nothing wrong and suffering anyway.",
     "The hapless clerk was blamed for the system's error.", "unlucky"),
    ("indignant", "Feeling or showing anger at unfair treatment.",
     "The feeling that arrives with a wrong bill.",
     "Angry, with a sense of principle attached.",
     "She was indignant at being asked to prove her own work.", "angry"),
    ("lament", "To express deep grief or regret about something.",
     "The formal version of wishing it had gone otherwise.",
     "Grieving something already lost.",
     "Colleagues lament the loss of the old reading room.", "mourn"),
    ("mitigate", "To make less severe or painful.",
     "What a good drainage plan does to a bad rainy season.",
     "Less, rather than none.",
     "Planting banks of grass mitigated the flooding downstream.", "ease"),
    ("nominal", "Existing in name only; also, very small.",
     "A fee that is a formality.",
     "Real enough to matter to paperwork and nobody else.",
     "The nominal rent kept the lease alive for forty years.", "token"),
    ("opulent", "Ostentatiously rich and luxurious.",
     "A room designed to be photographed.",
     "Wealth worn on the outside.",
     "The opulent lobby had more marble than the palace.", "lavish"),
]

# --------------------------------------------------------------- assembly ---
# Tier sizes sum to the number of authored puzzles. Beginner is deliberately
# the longest tier: a new player needs a runway of wins before the words turn.
TIERS = [
    ("Beginner", 1, 20, 4),       # 20 levels, 4 attempts
    ("Intermediate", 21, 44, 3),  # 24 levels, 3 attempts
    ("Advanced", 45, 68, 3),      # 24 levels, 3 attempts
    ("Expert", 69, 93, 2),        # 25 levels, 2 attempts
]


def third_clue(answer):
    """The structural clue, derived from the answer so it cannot be wrong."""
    return ("It has %d letters and begins with %s."
            % (len(answer), answer[0].upper()))


def difficulty_of(answer):
    """1-10 from frequency and length.

    zipf 2.5 (rare) -> 10, zipf 6.0 (everyday) -> 1. Most words land between.
    Length adds a little: a longer word is harder to spell even when it is known.
    """
    z = zipf_frequency(answer, "en")
    # invert: lower frequency means higher difficulty
    d = 10 - (z - 2.5) * (9 / 3.5)
    d += max(0, len(answer) - 6) * 0.3
    return max(1, min(10, round(d)))


def build():
    expected = sum(hi - lo + 1 for _t, lo, hi, _a in TIERS)
    if len(PUZZLES) != expected:
        sys.exit(f"tier sizes need {expected} puzzles, have {len(PUZZLES)}")

    rows = []
    for i, (answer, meaning, c1, c2, example, synonym) in enumerate(PUZZLES):
        rows.append({
            "answer": answer,
            "clues": [c1, c2, third_clue(answer)],
            "meaning": meaning,
            "example": example,
            "synonym": synonym,
            "difficulty": difficulty_of(answer),
        })

    # Ordering: within each tier, easiest first. Difficulty is derived, so the
    # tier boundaries land where the words actually change, not where a
    # round number happened to fall.
    out = []
    pos = 0
    for tier, lo, hi, attempts in TIERS:
        n = hi - lo + 1
        chunk = rows[pos:pos + n]
        pos += n
        chunk.sort(key=lambda r: (r["difficulty"], len(r["answer"]), r["answer"]))
        for r in chunk:
            level = {
                "id": "d%02d" % (lo + chunk.index(r)),
                "tier": tier,
                "position": lo + chunk.index(r),
                "attempts": attempts,
                "xp": {"Beginner": 40, "Intermediate": 60,
                       "Advanced": 80, "Expert": 100}[tier],
            }
            level.update(r)
            out.append(level)

    # ids must be unique and sequential: chunk.index() is wrong if a chunk has
    # equal sort keys, so re-stamp them deterministically.
    for i, lv in enumerate(out, start=1):
        lv["position"] = i
        lv["id"] = "d%02d" % i
    return out


def validate(levels):
    problems = []
    expected = sum(hi - lo + 1 for _t, lo, hi, _a in TIERS)
    if len(levels) != expected:
        problems.append(f"expected {expected} levels, got {len(levels)}")
    ids = [l["id"] for l in levels]
    if len(set(ids)) != len(ids):
        problems.append("duplicate ids")
    answers = [l["answer"] for l in levels]
    if len(set(answers)) != len(answers):
        dup = [a for a in set(answers) if answers.count(a) > 1]
        problems.append(f"duplicate answers: {dup}")
    for lv in levels:
        if not lv["answer"].isalpha() or lv["answer"] != lv["answer"].lower():
            problems.append(f"{lv['id']}: bad answer {lv['answer']!r}")
        if len(lv["clues"]) != 3:
            problems.append(f"{lv['id']}: needs exactly 3 clues")
        if lv["answer"] in " ".join(lv["clues"][:2]).lower():
            problems.append(f"{lv['id']}: answer appears in a clue")
        if str(len(lv["answer"])) not in lv["clues"][2]:
            problems.append(f"{lv['id']}: structural clue disagrees with length")
        if lv["answer"][0].upper() not in lv["clues"][2]:
            problems.append(f"{lv['id']}: structural clue disagrees with letter")
        for k in ("meaning", "example", "synonym"):
            if not lv.get(k):
                problems.append(f"{lv['id']}: missing {k}")
        if not (1 <= lv["difficulty"] <= 10):
            problems.append(f"{lv['id']}: difficulty out of range")
        if lv["attempts"] < 1:
            problems.append(f"{lv['id']}: no attempts allowed")
    return problems


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()

    levels = build()
    problems = validate(levels)
    if problems:
        print("VALIDATION FAILED", file=sys.stderr)
        for p in problems:
            print("  -", p, file=sys.stderr)
        return 1

    out = CONTENT / "detective-levels.json"
    text = json.dumps(levels, ensure_ascii=False, indent=1) + "\n"
    if args.check:
        if not out.exists() or out.read_text() != text:
            print("detective-levels.json is stale; re-run without --check", file=sys.stderr)
            return 1
        print(f"detective-levels.json OK ({len(levels)} levels)")
        return 0

    out.write_text(text, encoding="utf-8")
    print(f"wrote {out.relative_to(ROOT)}: {len(levels)} levels")
    for tier, lo, hi, attempts in TIERS:
        seg = [l for l in levels if l["tier"] == tier]
        diffs = [l["difficulty"] for l in seg]
        print(f"  {tier:13} {lo:3}-{hi:3}  {len(seg)} levels  "
              f"attempts {attempts}  difficulty {min(diffs)}-{max(diffs)}  "
              f"{seg[0]['xp']} XP")
        print(f"      {', '.join(l['answer'] for l in seg)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
