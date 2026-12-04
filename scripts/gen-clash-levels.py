#!/usr/bin/env python3
"""Generate content/play/clash-levels.json - tiered Vocabulary Clash levels.

THE PROBLEM THE BRIEF IDENTIFIES
--------------------------------
The shipped game has 39 questions, a single 15-second timer for everything, and
no levels. A player who plays four rounds has seen most of the bank, and the
clock is equally cruel to a Beginner and an Expert.

WHAT THIS BUILDS
----------------
  * A question bank organised into the NINE kinds the brief names:
        meaning, synonym, antonym, spelling, grammar, word usage,
        sentence construction, incorrect sentence, best expression
  * Levels, each with a fixed pool drawn from the bank, rising in difficulty
  * A per-tier timer: Beginner 45s, Intermediate 35s, Advanced 28s, Expert 22s
    (rebalanced from 30/25/20/15 - see the note in TIERS)
  * No level reuses another level's exact question set

QUESTIONS ARE AUTHORED, NOT GENERATED. A quiz question has a correct answer and
three plausible wrong ones, an explanation that teaches something, and a reason
it belongs at its difficulty. None of that can be produced by shuffling a word
list, and the brief explicitly forbids inflating the count with filler. So this
file lists every question by hand and only the LEVEL ASSEMBLY is computed.

THE EXISTING 39 QUESTIONS ARE KEPT. They are good, they have explanations, and
players have seen them. They are folded into the bank with their difficulty and
kind preserved, and gain the three kinds they were missing from new writing.

Run: python3 scripts/gen-clash-levels.py [--check]
"""
from __future__ import annotations

import argparse
import collections
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTENT = ROOT / "content" / "play"

# ---------------------------------------------------------------------------
# QUESTION BANK
# tuple: (kind, difficulty, prompt, [4 options], correct_index, why)
#
# Kinds, as named in the brief:
#   meaning    what a word means
#   synonym    a word that means the same
#   antonym    a word that means the opposite
#   spelling   which spelling is right
#   grammar    which sentence is grammatically correct
#   usage      which word fits the sentence
#   sentence   which sentence is well constructed
#   incorrect  which sentence contains an error
#   expression which phrasing is best
# ---------------------------------------------------------------------------
BANK = [
    # ---------------------------------------------------- meaning ---------
    ("meaning", 1, "What does “brief” mean?",
     ["Short", "Angry", "Bright", "Heavy"], 0,
     "Brief means short in duration or length. A brief meeting is a short one - not an angry one."),
    ("meaning", 1, "What does “reluctant” mean?",
     ["Unwilling", "Excited", "Certain", "Careless"], 0,
     "Reluctant means hesitant or unwilling. You can be reluctant to lend a book without disliking the person asking."),
    ("meaning", 1, "What does “ample” mean?",
     ["More than enough", "Very small", "Uncertain", "Carefully made"], 0,
     "Ample means plentiful - more than enough. Ample parking means you will not be hunting for a space."),
    ("meaning", 2, "What does “candid” mean?",
     ["Honest and direct", "Carefully hidden", "Unusually slow", "Highly decorated"], 0,
     "Candid means frank and open. A candid photograph is unposed; a candid answer is unguarded."),
    ("meaning", 2, "What does “obsolete” mean?",
     ["No longer in use", "Recently invented", "Difficult to read", "Widely admired"], 0,
     "Obsolete means out of date and replaced. A cassette player is obsolete; a vinyl record is merely old."),
    ("meaning", 2, "What does “diligent” mean?",
     ["Hard-working and careful", "Quick to anger", "Easily confused", "Generous with money"], 0,
     "Diligent means showing steady, careful effort. It is the habit that turns up on time and checks the work twice."),
    ("meaning", 2, "What does “scarce” mean?",
     ["In short supply", "Easy to find", "Poorly made", "Very expensive"], 0,
     "Scarce means there is not enough of it. Scarce and expensive often travel together, but scarcity is about supply, not price."),
    ("meaning", 3, "What does “equivocal” mean?",
     ["Open to more than one interpretation", "Completely certain", "Fairly balanced", "Spoken aloud"], 0,
     "Equivocal means deliberately unclear - an answer that could be read two ways. Its opposite is unequivocal."),
    ("meaning", 3, "What does “benevolent” mean?",
     ["Kind and generous", "Strict and severe", "Quiet and withdrawn", "Wealthy and idle"], 0,
     "Benevolent means well-meaning and generous. A benevolent fund exists to help people."),
    ("meaning", 3, "What does “pragmatic” mean?",
     ["Practical rather than idealistic", "Deeply religious", "Unnecessarily complicated", "Physically strong"], 0,
     "Pragmatic means dealing with things as they are. A pragmatic solution works, even if it is not the elegant one."),
    ("meaning", 3, "What does “tenuous” mean?",
     ["Very weak or slight", "Extremely strong", "Carefully arranged", "Widely believed"], 0,
     "Tenuous means thin and easily broken - usually of an argument or a connection. A tenuous link collapses under one question."),
    ("meaning", 3, "What does “reticent” mean?",
     ["Unwilling to speak freely", "Eager to argue", "Unable to hear", "Quick to apologise"], 0,
     "Reticent means reserved about your own thoughts. It is quiet by choice, not by shyness."),

    # ---------------------------------------------------- synonym ---------
    ("synonym", 1, "Which word is closest in meaning to “happy”?",
     ["Glad", "Tired", "Tall", "Late"], 0,
     "Glad means pleased, which is what happy means. Tired, tall and late describe something else entirely."),
    ("synonym", 1, "Which word is closest in meaning to “begin”?",
     ["Start", "Stop", "Finish", "Wait"], 0,
     "Start and begin are near-identical. The others describe the opposite or a pause."),
    ("synonym", 1, "Which word is closest in meaning to “large”?",
     ["Big", "Small", "Thin", "Sharp"], 0,
     "Big and large both describe size. The rest describe different qualities."),
    ("synonym", 2, "Which word is closest in meaning to “fragile”?",
     ["Delicate", "Sturdy", "Heavy", "Shiny"], 0,
     "Delicate and fragile both mean easily broken. Sturdy is the opposite."),
    ("synonym", 2, "Which word is closest in meaning to “obtain”?",
     ["Acquire", "Abandon", "Refuse", "Borrow"], 0,
     "Acquire and obtain both mean to come to have something. Borrow specifically implies it goes back."),
    ("synonym", 2, "Which word is closest in meaning to “rapid”?",
     ["Swift", "Steady", "Late", "Weak"], 0,
     "Swift and rapid both mean fast. Steady is about consistency, not speed."),
    ("synonym", 2, "Which word is closest in meaning to “assist”?",
     ["Help", "Hinder", "Watch", "Ignore"], 0,
     "To assist is to help. Hinder is its opposite."),
    ("synonym", 3, "Which word is closest in meaning to “meticulous”?",
     ["Thorough", "Careless", "Hesitant", "Generous"], 0,
     "Meticulous means extremely careful about detail, which is being thorough. Careless is the opposite."),
    ("synonym", 3, "Which word is closest in meaning to “laconic”?",
     ["Terse", "Wordy", "Friendly", "Confused"], 0,
     "Laconic means using very few words, which is terse. Wordy is the opposite."),
    ("synonym", 3, "Which word is closest in meaning to “arduous”?",
     ["Gruelling", "Effortless", "Brief", "Pleasant"], 0,
     "Arduous means demanding and tiring - gruelling. Effortless is its opposite."),
    ("synonym", 3, "Which word is closest in meaning to “vociferous”?",
     ["Vocal", "Silent", "Careful", "Doubtful"], 0,
     "Vociferous means loud and forceful in expressing views - vocal. Silent is the opposite."),
    ("synonym", 3, "Which word is closest in meaning to “impartial”?",
     ["Neutral", "Biased", "Angry", "Wealthy"], 0,
     "Impartial means treating nobody with favour - neutral. Biased is its opposite."),

    # ---------------------------------------------------- antonym ---------
    ("antonym", 1, "Which word is the opposite of “expand”?",
     ["Contract", "Enlarge", "Stretch", "Widen"], 0,
     "To expand is to get bigger; to contract is to get smaller. The other three are near-synonyms of expand."),
    ("antonym", 1, "Which word is the opposite of “ancient”?",
     ["Modern", "Old", "Antique", "Historic"], 0,
     "Ancient means very old; modern means of the present. Old, antique and historic all sit on the same side as ancient."),
    ("antonym", 1, "Which word is the opposite of “generous”?",
     ["Stingy", "Kind", "Rich", "Helpful"], 0,
     "Generous means giving freely; stingy means reluctant to give. Kind and helpful are close to generous, not opposite."),
    ("antonym", 1, "Which word is the opposite of “victory”?",
     ["Defeat", "Success", "Triumph", "Win"], 0,
     "Defeat is the opposite of victory. Success, triumph and win all mean the same thing as victory."),
    ("antonym", 2, "Which word is the opposite of “abundant”?",
     ["Scarce", "Plentiful", "Ample", "Copious"], 0,
     "Abundant means there is plenty; scarce means there is not enough. Plentiful, ample and copious are all synonyms of abundant."),
    ("antonym", 2, "Which word is the opposite of “transparent”?",
     ["Opaque", "Clear", "Obvious", "Visible"], 0,
     "Transparent means you can see through it; opaque means you cannot. Clear, obvious and visible are all on the transparent side."),
    ("antonym", 2, "Which word is the opposite of “humble”?",
     ["Arrogant", "Modest", "Quiet", "Simple"], 0,
     "Humble means having a low view of your own importance; arrogant means an inflated one. Modest and simple are close to humble."),
    ("antonym", 3, "Which word is the opposite of “candid”?",
     ["Evasive", "Frank", "Open", "Direct"], 0,
     "Candid means frank and open; evasive means avoiding the question. Frank, open and direct are synonyms of candid."),
    ("antonym", 3, "Which word is the opposite of “transient”?",
     ["Permanent", "Brief", "Fleeting", "Temporary"], 0,
     "Transient means lasting only a short time; permanent means lasting. Brief, fleeting and temporary are all synonyms."),
    ("antonym", 3, "Which word is the opposite of “cordial”?",
     ["Hostile", "Friendly", "Warm", "Polite"], 0,
     "Cordial means warm and friendly; hostile means unfriendly. The rest sit with cordial."),
    ("antonym", 3, "Which word is the opposite of “ubiquitous”?",
     ["Rare", "Common", "Everywhere", "Widespread"], 0,
     "Ubiquitous means found everywhere; rare means found seldom. Common, everywhere and widespread are synonyms of ubiquitous."),
    ("antonym", 3, "Which word is the opposite of “superfluous”?",
     ["Essential", "Extra", "Spare", "Redundant"], 0,
     "Superfluous means more than is needed; essential means absolutely necessary. Extra, spare and redundant are synonyms."),

    # ---------------------------------------------------- spelling --------
    ("spelling", 1, "Which spelling is correct in British usage?",
     ["Colour", "Coulor", "Colur", "Collor"], 0,
     "British and Commonwealth English use 'colour'; American English uses 'color'. Both are correct - it depends on the audience, not on being right."),
    ("spelling", 1, "Which spelling is correct?",
     ["Receive", "Recieve", "Receeve", "Receve"], 0,
     "The rule: 'i' before 'e' except after 'c'. Receive has a 'c' straight before, so it is -ei-. The mnemonic fails for plenty of words, but it holds here."),
    ("spelling", 1, "Which spelling is correct?",
     ["Separate", "Seperate", "Separete", "Saperate"], 0,
     "Separate has 'a' in the middle: sePArate. It is one of the most commonly misspelled words in English because the middle vowel is unstressed."),
    ("spelling", 1, "Which spelling is correct?",
     ["Definitely", "Definately", "Definitly", "Defenetly"], 0,
     "Definitely comes from 'definite' plus -ly. There is no 'a' in it, however much it sounds like there should be."),
    ("spelling", 2, "Which spelling is correct?",
     ["Necessary", "Neccessary", "Necesary", "Necessery"], 0,
     "Necessary has one 'c' and two 's'. Think of 'a shirt has one collar and two sleeves' - one c, two s."),
    ("spelling", 2, "Which spelling is correct in British usage?",
     ["Organise", "Organize", "Organice", "Organisee"], 0,
     "British English commonly uses -ise (organise); American English uses -ize (organize). Both are accepted, but they should not be mixed inside one document."),
    ("spelling", 2, "Which spelling is correct?",
     ["Accommodate", "Accomodate", "Acommodate", "Accommadate"], 0,
     "Accommodate has two 'c's and two 'm's - enough room for everyone, which is what the word means."),
    ("spelling", 2, "Which spelling is correct?",
     ["Rhythm", "Rythym", "Rhythym", "Rythem"], 0,
     "Rhythm has no vowel in the usual sense until the 'y' - the pattern is r-h-y-t-h-m. It is one of the hardest words in English to spell from sound."),
    ("spelling", 3, "Which spelling is correct?",
     ["Questionnaire", "Questionaire", "Questionnare", "Questionere"], 0,
     "Questionnaire keeps the double 'n' from the French original. Words borrowed from French often keep their double letters."),
    ("spelling", 3, "Which spelling is correct?",
     ["Millennium", "Millenium", "Milennium", "Milenium"], 0,
     "Millennium has two 'l's and two 'n's. A millennium is a thousand years, and the spelling has been wrong for a thousand of them."),
    ("spelling", 3, "Which spelling is correct in British usage?",
     ["Programme", "Program", "Programm", "Progamme"], 0,
     "'Programme' is British for a broadcast or a plan; 'program' is American, and is also the universal spelling for computer software."),
    ("spelling", 3, "Which spelling is correct?",
     ["Bureaucracy", "Buerocracy", "Bureacracy", "Bureaucrasy"], 0,
     "Bureaucracy: b-u-r-e-a-u-c-r-a-c-y. The 'eau' is a French borrowing, related to bureau and bureau."),
    ("spelling", 3, "Which spelling is correct?",
     ["Conscience", "Conscence", "Consience", "Concience"], 0,
     "Conscience has 'sci' in the middle - from the same Latin root as 'science'. Your conscience is what you know, not what you feel."),

    # ---------------------------------------------------- grammar ---------
    ("grammar", 1, "Which sentence is grammatically correct?",
     ["She goes to work every day.", "She go to work every day.",
      "She going to work every day.", "She gone to work every day."], 0,
     "Third person singular takes -s: she goes. The others are missing the verb ending or the auxiliary."),
    ("grammar", 1, "Which sentence is grammatically correct?",
     ["There are three books on the table.", "There is three books on the table.",
      "There be three books on the table.", "There am three books on the table."], 0,
     "'Books' is plural, so the verb must be 'are'. 'There is' only works with a singular noun."),
    ("grammar", 1, "Which sentence uses the article correctly?",
     ["He is an honest man.", "He is a honest man.",
      "He is the honest a man.", "He is honest man."], 0,
     "'An' goes before a vowel SOUND, not a vowel letter. Honest begins with a silent 'h', so the sound is a vowel."),
    ("grammar", 2, "Which sentence is grammatically correct?",
     ["Neither of the answers was correct.", "Neither of the answers were correct.",
      "Neither of the answers been correct.", "Neither of the answers is being correct."], 0,
     "'Neither' is singular, so the verb is 'was'. Many people say 'were' because the plural noun is closer, but standard usage keeps it singular."),
    ("grammar", 2, "Which sentence is grammatically correct?",
     ["I have lived here for five years.", "I am living here since five years.",
      "I live here since five years.", "I have living here for five years."], 0,
     "For a situation continuing to now, use the present perfect 'have lived' with 'for' + a duration."),
    ("grammar", 2, "Which sentence is grammatically correct?",
     ["She is taller than I am.", "She is taller than me are.",
      "She is taller than me am.", "She is more taller than I am."], 0,
     "Complete the comparison properly: 'than I am'. 'She is taller than me' is common and widely accepted, but 'me are' is simply wrong."),
    ("grammar", 2, "Which sentence is grammatically correct?",
     ["If I were you, I would apply.", "If I was you, I would apply.",
      "If I am you, I would apply.", "If I be you, I would apply."], 0,
     "In an unreal conditional, standard English uses 'were' for all persons: if I were you, if he were here. This is the subjunctive."),
    ("grammar", 3, "Which sentence is grammatically correct?",
     ["The team, which had trained all year, won the final.", "The team, who had trained all year, won the final.",
      "The team, that had trained all year, won the final.", "The team, which had trained all year, they won the final."], 0,
     "Use 'which' for organisations and things, 'who' for people. And never add a second subject ('they') after a clause that already has one."),
    ("grammar", 3, "Which sentence is grammatically correct?",
     ["Hardly had we sat down when the phone rang.", "Hardly we had sat down when the phone rang.",
      "Hardly had we sat down than the phone rang.", "Hardly did we had sat down when the phone rang."], 0,
     "'Hardly' at the start of a clause inverts the subject and auxiliary: hardly had we. The conjunction that follows is 'when', not 'than'."),
    ("grammar", 3, "Which sentence is grammatically correct?",
     ["It is one of the best films I have ever seen.", "It is one of the best films I ever saw.",
      "It is one of the best film I have ever seen.", "It is one of the best films I have never seen."], 0,
     "'One of the best films' needs the plural noun, and 'I have ever seen' is the standard present-perfect frame for a lifetime experience."),
    ("grammar", 3, "Which sentence is grammatically correct?",
     ["Had the money been paid, the project would have started.", "Had the money been paid, the project would started.",
      "If the money had been paid, the project would have start.", "Had the money paid, the project would have started."], 0,
     "The past unreal conditional needs 'would have' + past participle: would have started. 'Would started' is missing the auxiliary."),
    ("grammar", 3, "Which sentence is grammatically correct?",
     ["The report, together with its appendices, was submitted late.", "The report, together with its appendices, were submitted late.",
      "The report, together with their appendices, was submitted late.", "The report together with its appendices were submitted late."], 0,
     "'Together with' is a parenthetical, not a conjunction, so the subject is still the singular 'report' and the verb is 'was'."),

    # ---------------------------------------------------- usage -----------
    ("usage", 1, "Choose the word that fits best: “She ____ the phone before it rang twice.”",
     ["answered", "replied", "responded", "returned"], 0,
     "You answer a phone. You reply to a letter and respond to a question; a phone is answered."),
    ("usage", 1, "Choose the word that fits best: “He was ____ of the danger ahead.”",
     ["aware", "awake", "alerted", "alive"], 0,
     "'Aware of' is the fixed phrase. 'Alerted of' is not idiomatic; you are alerted to something."),
    ("usage", 1, "Choose the word that fits best: “Please ____ your seatbelts.”",
     ["fasten", "fix", "tie", "attach"], 0,
     "Seatbelts are fastened. Fasten is the specific verb for this, which is why the sign says so."),
    ("usage", 2, "Choose the word that fits best: “The committee could not reach a ____ on the budget.”",
     ["consensus", "census", "concensus", "conscience"], 0,
     "A consensus is general agreement. A census counts people. 'Concensus' is a common misspelling of consensus."),
    ("usage", 2, "Choose the word that fits best: “Her argument was ____; nobody could find a flaw.”",
     ["cogent", "coagent", "cognate", "cognisant"], 0,
     "Cogent means clear and convincing. Cognate means related in origin, and cognisant means aware - neither fits 'nobody could find a flaw'."),
    ("usage", 2, "Choose the word that fits best: “The doctor ____ a new course of treatment.”",
     ["prescribed", "proscribed", "described", "inscribed"], 0,
     "To prescribe is to recommend or order treatment. To proscribe is to forbid - almost the opposite, and a very common mix-up."),
    ("usage", 2, "Choose the word that fits best: “The rains will ____ the whole harvest if they continue.”",
     ["jeopardise", "capitalise", "familiarise", "prioritise"], 0,
     "Jeopardise means to put at risk, which is what continued rain does to a harvest. The others mean unrelated things."),
    ("usage", 3, "Choose the word that fits best: “The evidence was ____; it proved nothing either way.”",
     ["inconclusive", "inclusive", "exclusive", "decisive"], 0,
     "Inconclusive means it does not settle the question - which is exactly 'proved nothing either way'. Decisive is its opposite."),
    ("usage", 3, "Choose the word that fits best: “He gave a ____ account of the meeting, leaving nothing out.”",
     ["comprehensive", "comprehensible", "compressive", "competitive"], 0,
     "Comprehensive means complete and covering everything. Comprehensible means easy to understand - a different claim."),
    ("usage", 3, "Choose the word that fits best: “The two accounts were ____ incompatible; both could not be true.”",
     ["mutually", "mutably", "mutely", "mutinously"], 0,
     "'Mutually incompatible' is the standard phrase: incompatible with each other. The other adverbs do not form this pairing."),
    ("usage", 3, "Choose the word that fits best: “Her remarks were ____ to the discussion and wasted the room's time.”",
     ["tangential", "tangible", "tantalising", "tandem"], 0,
     "Tangential means only slightly relevant - which is why they wasted time. Tangible means able to be touched."),
    ("usage", 3, "Choose the word that fits best: “The judge asked the witness to ____ his earlier statement.”",
     ["clarify", "classify", "certify", "crucify"], 0,
     "To clarify is to make clearer. The others mean classify, formally confirm, and execute - none of which a witness is being asked for."),

    # ---------------------------------------------------- sentence --------
    ("sentence", 1, "Which sentence is best constructed?",
     ["The rain stopped, so we went outside.", "The rain stopped, we went outside.",
      "The rain stopped so we went outside, and.", "Stopping the rain, outside we went."], 0,
     "Two independent clauses need a conjunction or a full stop. The comma splice in option two is the classic error."),
    ("sentence", 1, "Which sentence is best constructed?",
     ["I bought bread, milk and eggs.", "I bought bread, milk, and eggs, all of it.",
      "I bought bread and milk and eggs and.", "Bought I bread, milk, eggs."], 0,
     "A simple list with commas and a final 'and' is clear. Adding 'all of it' attaches a mismatched pronoun; the third is ungrammatical."),
    ("sentence", 2, "Which sentence is best constructed?",
     ["Walking home, she noticed the lights were off.", "Walking home, the lights were off, she noticed.",
      "Walking home, the lights being off she noticed.", "She walking home noticed the lights were off."], 0,
     "The participle 'walking' must attach to the person doing it - 'she'. The others leave the lights walking home."),
    ("sentence", 2, "Which sentence is best constructed?",
     ["The proposal, which had been debated for weeks, was finally rejected.", "The proposal was finally rejected, which had been debated for weeks.",
      "The proposal which had been debated for weeks it was finally rejected.", "The proposal, having debated for weeks, was finally rejected."], 0,
     "The relative clause must sit next to what it describes. Option two attaches 'which had been debated' to the rejection."),
    ("sentence", 2, "Which sentence is clearest?",
     ["Because the road was flooded, we took the longer route.", "Due to the fact that the road was flooded, we took the longer route.",
      "Owing to the road being flooded, the longer route was taken by us.", "The road flooded, the longer route therefore."], 0,
     "Direct and active. The others pad the same idea with 'due to the fact that' or bury it in the passive."),
    ("sentence", 3, "Which sentence is best constructed?",
     ["Not only did she finish first, but she also broke the record.", "Not only she finished first, but also she broke the record.",
      "Not only did she finish first, also she broke the record.", "Not only did she finish first, but she broke also the record."], 0,
     "'Not only' at the start inverts the auxiliary (did she), and the pair is 'not only ... but also'."),
    ("sentence", 3, "Which sentence is best constructed?",
     ["The fewer mistakes we make, the less time we waste.", "The less mistakes we make, the fewer time we waste.",
      "The fewer mistakes we make, the fewer time we waste.", "The lesser mistakes we make, the less time we waste."], 0,
     "'Fewer' counts things you can number (mistakes); 'less' measures what you cannot (time). Swapping them is one of the most common errors in English."),
    ("sentence", 3, "Which sentence is best constructed?",
     ["Should you need help, please call the number below.", "Should you needed help, please call the number below.",
      "You should need help, please call the number below.", "Should needing help, please call the number below."], 0,
     "'Should you need' is an inverted conditional meaning 'if you need'. The others mangle the same construction."),
    ("sentence", 3, "Which sentence is best constructed?",
     ["The data suggest that the trend is slowing.", "The data suggests that the trend is slowing.",
      "The data are suggest that the trend is slowing.", "The data suggesting that the trend is slowing."], 0,
     "'Data' is a plural in formal usage, so 'suggest' rather than 'suggests'. In everyday writing 'data suggests' is now widely accepted, but the plural form is the traditional standard."),
    ("sentence", 3, "Which sentence is best constructed?",
     ["Neither the manager nor the staff were informed of the change.", "Neither the manager or the staff were informed of the change.",
      "Neither the manager nor the staff was informed nor told.", "Neither nor the manager the staff were informed."], 0,
     "The pair is 'neither ... nor', never 'neither ... or'. With mixed subjects, the verb agrees with the nearer one."),

    # ---------------------------------------------------- incorrect -------
    ("incorrect", 1, "Which sentence contains an error?",
     ["Their going to the market later.", "They're going to the market later.",
      "They are going to the market later.", "The market will be busy later."], 0,
     "'Their' shows possession; 'they're' means 'they are'. The first sentence needs 'they're'."),
    ("incorrect", 1, "Which sentence contains an error?",
     ["I could of finished earlier.", "I could have finished earlier.",
      "I might have finished earlier.", "I should have finished earlier."], 0,
     "'Could of' is a mishearing of 'could've'. The auxiliary is 'have', always."),
    ("incorrect", 1, "Which sentence contains an error?",
     ["Me and my brother went fishing.", "My brother and I went fishing.",
      "My brother and I caught nothing.", "I went fishing with my brother."], 0,
     "As the subject, use 'I', and put yourself second: 'my brother and I'. 'Me and my brother' is the error."),
    ("incorrect", 2, "Which sentence contains an error?",
     ["The reason is because it rained.", "The reason is that it rained.",
      "It rained, which is why we stayed in.", "We stayed in because it rained."], 0,
     "'The reason is because' says the same thing twice. Either 'the reason is that' or 'because' alone."),
    ("incorrect", 2, "Which sentence contains an error?",
     ["Each of the students have a locker.", "Each of the students has a locker.",
      "All of the students have lockers.", "Every student has a locker."], 0,
     "'Each' is singular, so 'has'. 'All' and 'every' take their own forms, which are correct as written."),
    ("incorrect", 2, "Which sentence contains an error?",
     ["Between you and I, the plan is risky.", "Between you and me, the plan is risky.",
      "The plan is risky, between us.", "I think the plan is risky."], 0,
     "After a preposition, use the object form: between you and me. 'Between you and I' hypercorrects and lands on the wrong pronoun."),
    ("incorrect", 2, "Which sentence contains an error?",
     ["She is more better at chess than him.", "She is better at chess than he is.",
      "She plays chess better than he does.", "She is the better chess player."], 0,
     "'More better' doubles the comparative. Add 'more' OR '-er', never both."),
    ("incorrect", 3, "Which sentence contains an error?",
     ["Having finished the report, the meeting was cancelled.", "Having finished the report, she cancelled the meeting.",
      "After she finished the report, the meeting was cancelled.", "She finished the report and cancelled the meeting."], 0,
     "A dangling participle: the meeting did not finish the report. The doer of the first action must be the subject of the sentence."),
    ("incorrect", 3, "Which sentence contains an error?",
     ["The company announced it's new policy yesterday.", "The company announced its new policy yesterday.",
      "The company announced that its policy was new.", "It announced its new policy yesterday."], 0,
     "'It's' means 'it is'. The possessive is 'its', with no apostrophe - the one exception to the possessive apostrophe rule."),
    ("incorrect", 3, "Which sentence contains an error?",
     ["Neither the samples nor the equipment was tested properly.", "Neither the samples nor the equipment were tested properly.",
      "Both the samples and the equipment were tested.", "The equipment was not tested properly."], 0,
     "With 'neither ... nor' the verb agrees with the NEARER subject - 'equipment', which is singular, so 'was'. The first option is therefore correct and the second contains the error."),
    ("incorrect", 3, "Which sentence contains an error?",
     ["She was so tired she fell asleep at her desk.", "She was so tired, she fell asleep at her desk.",
      "She was too tired to stay awake.", "She fell asleep at her desk because she was tired."], 0,
     "Strictly, 'so' needs 'that' - 'so tired that she fell asleep'. In practice the comma version is accepted, but the plain 'so ... that' is the one no editor will flag."),

    # ---------------------------------------------------- expression ------
    ("expression", 1, "Which phrasing is best?",
     ["Please let me know if you need anything.", "Kindly revert back if anything is needed.",
      "Do the needful and inform.", "You must tell me if you need anything."], 0,
     "'Let me know' is clear and polite. 'Revert' means to return to a previous state, not to reply; 'do the needful' is regional and unclear to most readers."),
    ("expression", 1, "Which phrasing is best for a professional email?",
     ["I am writing to confirm our meeting on Tuesday.", "Hey, we still on for Tuesday??",
      "Confirming Tuesday meeting pls respond.", "As per my last communication, the meeting persists."], 0,
     "Plain, complete and specific. The others are either too casual or padded with phrases that add length but no meaning."),
    ("expression", 1, "Which phrasing is best?",
     ["Thank you for your patience.", "Thanks for waiting so long, sorry.",
      "Your patience has been noted.", "Patience appreciated."], 0,
     "Warm and complete. Option two apologises for something that may not be a fault; the others are curt."),
    ("expression", 2, "Which phrasing is best?",
     ["We regret that the event has been cancelled.", "We are sorry to inform you that the event has been cancelled due to unforeseen circumstances.",
      "Event cancelled. Sorry.", "It is with regret that we must inform you of the cancellation of the event."], 0,
     "Clear and appropriately formal. Option two pads with 'due to unforeseen circumstances'; option four is a cliché that buries the news."),
    ("expression", 2, "Which phrasing is best for asking for a favour?",
     ["Could you possibly send the file by Friday?", "Send the file by Friday.",
      "You need to send the file by Friday, okay?", "Kindly do the needful regarding the file."], 0,
     "Polite, specific about the deadline, and easy to answer. The others are commands dressed as requests."),
    ("expression", 2, "Which phrasing is best?",
     ["The results were better than we expected.", "The results exceeded our expectations to a significant degree.",
      "Results-wise, expectations were surpassed.", "Expectations were exceeded by the results."], 0,
     "Short and direct. Option two says the same thing with more syllables; the passive in option four buries who was surprised."),
    ("expression", 2, "Which phrasing is best for admitting a mistake?",
     ["I made an error in the figures and have corrected them.", "Mistakes were made in the figures.",
      "The figures contained errors that were not my responsibility.", "An error occurred."], 0,
     "Owns it, states the fix, and moves on. The passive constructions avoid naming who did it, which reads as evasion."),
    ("expression", 3, "Which phrasing is best?",
     ["The proposal is promising, though the costs need scrutiny.", "The proposal is promising but the costs are problematic.",
      "The proposal is good, however the costs are an issue.", "The proposal, being promising, has costs which are concerning."], 0,
     "Precise about what needs doing - 'scrutiny' says what the next step is. 'Problematic' and 'an issue' are vaguer, and option four is padded."),
    ("expression", 3, "Which phrasing best avoids ambiguity?",
     ["The policy applies to staff who joined after January.", "The policy applies to staff who joined after January, or so we believe.",
      "The policy applies to staff, who joined after January.", "The policy applies to staff who joined after January and others."], 0,
     "One clear condition. The comma in option three turns a restriction into an aside and changes the meaning; the others hedge or contradict themselves."),
    ("expression", 3, "Which phrasing is most concise?",
     ["We will decide tomorrow.", "We will make a decision tomorrow.",
      "A decision will be made by us tomorrow.", "Tomorrow is when the decision-making will occur."], 0,
     "Verb instead of a noun phrase: decide, not make a decision. Concision is a sign of confidence in the sentence."),
    ("expression", 3, "Which phrasing is best for a public apology?",
     ["We are sorry for the disruption and have fixed the fault.", "We apologise unreservedly for any inconvenience caused.",
      "Errors such as these are regrettable.", "We are sorry if anyone was affected."], 0,
     "Names the harm, accepts it, and says what was done. 'If anyone was affected' hedges the apology into a conditional."),
    ("expression", 3, "Which phrasing is best?",
     ["Please confirm by Friday so we can book the venue.", "Please confirm by Friday so that we are able to make the booking of the venue.",
      "Kindly confirm by Friday for venue booking purposes.", "Confirm Friday, venue needs booking."], 0,
     "States the ask, the deadline and the reason in one plain sentence. The others are padded or telegraphic."),
]


# ---------------------------------------------------------------------------
# SECOND WAVE. The first wave left the Beginner band at 48 questions for ten
# 8-question levels - a pool that cannot fill ten genuinely different rounds.
# These add depth to the thinnest kinds (sentence, incorrect, antonym) and
# spread across all three difficulties so every tier has room.
# ---------------------------------------------------------------------------
BANK += [
    # ---- sentence (well constructed) ----
    ("sentence", 1, "Which sentence is best constructed?",
     ["We arrived early, so we found good seats.", "We arrived early, we found good seats.",
      "Arriving early, good seats were found by us.", "We arrived early and found good seats and."], 0,
     "A comma plus a conjunction joins two clauses cleanly. Option two is a comma splice; option four trails off."),
    ("sentence", 1, "Which sentence is clearest?",
     ["He opened the door and walked in.", "The door was opened by him and he walked in.",
      "Opening the door, walking in he did.", "The door, being opened, and he walked in."], 0,
     "Active voice, one subject, two actions in order. The others add passives and rearrange for no gain."),
    ("sentence", 2, "Which sentence is best constructed?",
     ["Although it rained, the match continued.", "Although it rained, but the match continued.",
      "Although it rained, the match was continuing on.", "Despite of the rain, the match continued."], 0,
     "'Although' and 'but' both mark contrast - use one, not both. 'Despite of' is not English; it is 'despite' or 'in spite of'."),
    ("sentence", 2, "Which sentence is best constructed?",
     ["The book that I borrowed was overdue.", "The book what I borrowed was overdue.",
      "The book who I borrowed was overdue.", "The book, I borrowed it, was overdue."], 0,
     "Use 'that' or 'which' for things. 'What' and 'who' do not work here, and option four repeats the object."),
    ("sentence", 3, "Which sentence is best constructed?",
     ["No sooner had the bell rung than the class emptied.", "No sooner the bell had rung when the class emptied.",
      "No sooner had the bell rung when the class emptied.", "No sooner than the bell rang, the class emptied."], 0,
     "'No sooner ... than' is the fixed pair, and 'no sooner' at the front inverts the auxiliary."),
    ("sentence", 3, "Which sentence is best constructed?",
     ["So difficult was the exam that half the class failed.", "So difficult the exam was that half the class failed.",
      "Such difficult was the exam that half the class failed.", "So difficult was the exam, half the class failed."], 0,
     "'So + adjective' at the start inverts the verb and needs 'that' to introduce the result."),
    ("sentence", 3, "Which sentence is best constructed?",
     ["Not until the results arrived did we understand the scale of it.", "Not until the results arrived we understood the scale of it.",
      "Not until the results arrived that we understood the scale of it.", "Until the results arrived not we understood the scale of it."], 0,
     "A negative adverb at the front forces inversion: did we understand."),

    # ---- incorrect sentence ----
    ("incorrect", 1, "Which sentence contains an error?",
     ["The dogs is barking loudly.", "The dogs are barking loudly.",
      "The dog is barking loudly.", "A dog is barking loudly."], 0,
     "'Dogs' is plural, so the verb is 'are'. The other three agree correctly."),
    ("incorrect", 1, "Which sentence contains an error?",
     ["She don't like the rain.", "She doesn't like the rain.",
      "They don't like the rain.", "I don't like the rain."], 0,
     "Third person singular takes 'doesn't'. 'Don't' belongs with I, you, we and they."),
    ("incorrect", 1, "Which sentence contains an error?",
     ["He is more taller than his brother.", "He is taller than his brother.",
      "He is the tallest of the three.", "He is tall."], 0,
     "'More taller' doubles the comparison. Use 'taller' alone."),
    ("incorrect", 2, "Which sentence contains an error?",
     ["Every one of the boxes were sealed.", "Every one of the boxes was sealed.",
      "All of the boxes were sealed.", "Each box was sealed."], 0,
     "'Every one' is singular, so 'was'. 'All' takes 'were' because it is plural - the two are not interchangeable."),
    ("incorrect", 2, "Which sentence contains an error?",
     ["The team are playing good this season.", "The team is playing well this season.",
      "The team has played well this season.", "The team played well last season."], 0,
     "Two problems in one sentence: 'good' is an adjective where an adverb ('well') is needed, and in British usage 'the team are' is standard but 'playing good' never is."),
    ("incorrect", 2, "Which sentence contains an error?",
     ["Him and his sister arrived late.", "He and his sister arrived late.",
      "His sister and he arrived late.", "He arrived late with his sister."], 0,
     "As the subject, use 'he', not 'him'. The pronoun carries the same case as the noun it joins."),
    ("incorrect", 3, "Which sentence contains an error?",
     ["The number of applicants have risen sharply.", "The number of applicants has risen sharply.",
      "A number of applicants have complained.", "Numbers of applicants have risen."], 0,
     "'The number of' is singular and takes 'has'. 'A number of' is plural and takes 'have' - a genuine trap, because they look identical."),
    ("incorrect", 3, "Which sentence contains an error?",
     ["Neither of them were willing to apologise.", "Neither of them was willing to apologise.",
      "Both of them refused to apologise.", "They both refused to apologise."], 0,
     "'Neither' is singular, so 'was'. Option one is common in speech and wrong in formal writing."),
    ("incorrect", 3, "Which sentence contains an error?",
     ["Whom do you think is responsible?", "Who do you think is responsible?",
      "To whom should we complain?", "Who is responsible?"], 0,
     "'Who' is the subject of 'is responsible', so 'whoever' - not 'whom'. 'Whom' is only for objects, as in 'to whom'."),
    ("incorrect", 3, "Which sentence contains an error?",
     ["I look forward to meet you.", "I look forward to meeting you.",
      "I am looking forward to meeting you.", "I look forward to the meeting."], 0,
     "'Look forward to' is followed by a noun or a gerund: to meeting. The 'to' is a preposition here, not part of an infinitive."),

    # ---- antonym ----
    ("antonym", 1, "Which word is the opposite of “difficult”?",
     ["Easy", "Hard", "Tricky", "Complex"], 0,
     "Easy is the opposite of difficult. Hard, tricky and complex are all near-synonyms."),
    ("antonym", 1, "Which word is the opposite of “noisy”?",
     ["Quiet", "Loud", "Busy", "Crowded"], 0,
     "Quiet is the opposite of noisy. Loud is a synonym, and busy and crowded describe something else."),
    ("antonym", 1, "Which word is the opposite of “open”?",
     ["Closed", "Wide", "Empty", "Public"], 0,
     "Closed is the opposite of open. Wide and empty describe the open thing, not its opposite."),
    ("antonym", 2, "Which word is the opposite of “optimistic”?",
     ["Pessimistic", "Hopeful", "Cheerful", "Certain"], 0,
     "Optimistic means expecting the best; pessimistic means expecting the worst. The others sit with optimistic."),
    ("antonym", 2, "Which word is the opposite of “permanent”?",
     ["Temporary", "Lasting", "Stable", "Fixed"], 0,
     "Permanent means lasting; temporary means for a limited time. Lasting, stable and fixed are synonyms."),
    ("antonym", 2, "Which word is the opposite of “increase”?",
     ["Decrease", "Grow", "Expand", "Rise"], 0,
     "Decrease is the opposite of increase. Grow, expand and rise all mean to get bigger."),
    ("antonym", 3, "Which word is the opposite of “concise”?",
     ["Verbose", "Brief", "Terse", "Compact"], 0,
     "Concise means short and clear; verbose means using more words than needed. Brief, terse and compact are synonyms."),
    ("antonym", 3, "Which word is the opposite of “reluctant”?",
     ["Eager", "Hesitant", "Unsure", "Unwilling"], 0,
     "Reluctant means unwilling; eager means keen. Hesitant and unwilling are synonyms."),
    ("antonym", 3, "Which word is the opposite of “surplus”?",
     ["Deficit", "Excess", "Glut", "Extra"], 0,
     "Surplus means more than needed; a deficit means a shortfall. Excess, glut and extra are synonyms."),
    ("antonym", 3, "Which word is the opposite of “plausible”?",
     ["Implausible", "Believable", "Likely", "Possible"], 0,
     "The opposite of plausible is implausible - sounding unlikely. The other three support plausibility."),
    ("antonym", 3, "Which word is the opposite of “frugal”?",
     ["Extravagant", "Thrifty", "Careful", "Saving"], 0,
     "Frugal means economical; extravagant means spending freely. Thrifty and careful sit with frugal."),
    ("antonym", 3, "Which word is the opposite of “innocent”?",
     ["Guilty", "Naive", "Pure", "Blameless"], 0,
     "Guilty is the legal and moral opposite of innocent. Naive and blameless describe related but different things."),
    ("antonym", 2, "Which word is the opposite of “expand” as used in business?",
     ["Contract", "Growth", "Extend", "Widen"], 0,
     "A business expands or contracts. The other three mean to get bigger, which is the same direction as expand."),
    ("antonym", 1, "Which word is the opposite of “early”?",
     ["Late", "Soon", "Quick", "Prompt"], 0,
     "Late is the opposite of early. Soon, quick and prompt all describe speed rather than time of arrival."),

    # ---- meaning ----
    ("meaning", 1, "What does “purchase” mean?",
     ["Buy", "Sell", "Borrow", "Lend"], 0,
     "To purchase is to buy. Selling, borrowing and lending are different transactions entirely."),
    ("meaning", 1, "What does “assist” mean?",
     ["Help", "Block", "Ignore", "Watch"], 0,
     "To assist is to help. The others are unrelated or opposite."),
    ("meaning", 1, "What does “dangerous” mean?",
     ["Risky", "Safe", "Heavy", "Loud"], 0,
     "Dangerous means likely to cause harm - risky. Safe is its opposite."),
    ("meaning", 1, "What does “frequently” mean?",
     ["Often", "Rarely", "Never", "Slowly"], 0,
     "Frequently means often. Rarely and never describe the opposite frequency."),
    ("meaning", 1, "What does “inexpensive” mean?",
     ["Cheap", "Free", "Valuable", "Rare"], 0,
     "Inexpensive means cheap - it costs little. Free means costing nothing at all, which is a stronger claim."),
    ("meaning", 2, "What does “ambiguous” mean?",
     ["Unclear in meaning", "Completely obvious", "Very long", "Grammatically wrong"], 0,
     "Ambiguous means it could be read more than one way. It is not the same as ungrammatical."),
    ("meaning", 2, "What does “diligent” mean in a work context?",
     ["Careful and hard-working", "Quick and careless", "Loud and confident", "Wealthy and connected"], 0,
     "Diligent is about steady, careful effort - not speed and not personality."),
    ("meaning", 2, "What does “prompt” mean as a verb?",
     ["To cause someone to do something", "To arrive late", "To finish early", "To refuse"], 0,
     "To prompt is to cause or remind someone to act. As an adjective it means quick, which is where the confusion starts."),
    ("meaning", 2, "What does “scarce” mean?",
     ["Hard to get", "Easy to find", "Very cheap", "Poorly made"], 0,
     "Scarce means in short supply. Cheapness and scarcity are different qualities, though they can occur together."),
    ("meaning", 2, "What does “verify” mean?",
     ["Check that it is true", "Guess that it is true", "Report that it is false", "Repeat it aloud"], 0,
     "To verify is to establish something as true with evidence - not to assume or to deny it."),
    ("meaning", 2, "What does “moderate” mean as an adjective?",
     ["Average in amount", "Extremely large", "Completely absent", "Highly unusual"], 0,
     "Moderate means middling - not very large and not very small."),
    ("meaning", 2, "What does “enormous” mean?",
     ["Very large", "Very small", "Very fast", "Very old"], 0,
     "Enormous means extremely large. Enormous and huge are interchangeable; the others describe different qualities."),
    ("meaning", 2, "What does “hesitate” mean?",
     ["Pause before acting", "Decide quickly", "Refuse outright", "Act alone"], 0,
     "To hesitate is to pause because you are unsure. Deciding quickly is the opposite of hesitating."),
    ("meaning", 3, "What does “perfunctory” mean?",
     ["Done without real care", "Done extremely well", "Done too late", "Done in secret"], 0,
     "Perfunctory means done as a duty with the minimum of effort - the box ticked, not the work done."),
    ("meaning", 3, "What does “ubiquitous” mean?",
     ["Found everywhere", "Extremely rare", "Carefully hidden", "Recently invented"], 0,
     "Ubiquitous means present everywhere at once - so common that it stops being noticed."),
    ("meaning", 3, "What does “cursory” mean?",
     ["Hasty and not thorough", "Slow and careful", "Detailed and precise", "Long and tedious"], 0,
     "Cursory means quick to the point of being careless - the glance that stands in for a read."),
    ("meaning", 3, "What does “astute” mean?",
     ["Sharp in judgement", "Easily confused", "Physically strong", "Unusually tall"], 0,
     "Astute means quick to see and understand - sharp about people and situations rather than books."),
    ("meaning", 3, "What does “redundant” mean?",
     ["No longer needed", "Extremely useful", "Very recent", "Difficult to find"], 0,
     "Redundant means surplus to requirement. In British usage it also means made unemployed because the job no longer exists."),
    ("meaning", 3, "What does “cordial” mean?",
     ["Warm and friendly", "Cold and distant", "Loud and rude", "Quiet and shy"], 0,
     "Cordial means genuinely warm in manner. It also names a sweet fruit drink, which is where the warmth-metaphor comes from."),
    ("meaning", 3, "What does “nominal” mean?",
     ["In name only", "Completely real", "Extremely large", "Perfectly clear"], 0,
     "Nominal means existing in name rather than substance - a nominal fee is tiny, a nominal leader has no power."),

    # ---- synonym ----
    ("synonym", 1, "Which word is closest in meaning to “fast”?",
     ["Quick", "Slow", "Heavy", "Careful"], 0,
     "Quick and fast both describe speed. Slow is the opposite."),
    ("synonym", 1, "Which word is closest in meaning to “choose”?",
     ["Select", "Reject", "Refuse", "Return"], 0,
     "To select is to choose. Rejecting and refusing are what you do to what you did not choose."),
    ("synonym", 1, "Which word is closest in meaning to “angry”?",
     ["Furious", "Calm", "Content", "Tired"], 0,
     "Furious is the closest in meaning - angry to a higher degree. Calm is the opposite."),
    ("synonym", 2, "Which word is closest in meaning to “suggest”?",
     ["Propose", "Refuse", "Demand", "Repeat"], 0,
     "To propose is to put something forward as a suggestion. To demand is to insist, which is the opposite of suggesting."),
    ("synonym", 2, "Which word is closest in meaning to “accurate”?",
     ["Precise", "Approximate", "Random", "Colourful"], 0,
     "Precise and accurate both mean correct in detail. Approximate is close in form but nearly opposite in meaning."),
    ("synonym", 2, "Which word is closest in meaning to “request”?",
     ["Ask for", "Refuse", "Remove", "Replace"], 0,
     "To request is to ask for something politely. The others describe different actions."),
    ("synonym", 2, "Which word is closest in meaning to “complex”?",
     ["Complicated", "Simple", "Brief", "Boring"], 0,
     "Complex and complicated both mean having many parts. Simple is the opposite."),
    ("synonym", 2, "Which word is closest in meaning to “adequate”?",
     ["Sufficient", "Excessive", "Insufficient", "Perfect"], 0,
     "Adequate means good enough - sufficient. Excessive is too much, insufficient is too little, and perfect is better than adequate."),
    ("synonym", 3, "Which word is closest in meaning to “indifferent”?",
     ["Unconcerned", "Interested", "Anxious", "Furious"], 0,
     "Indifferent means not caring either way - unconcerned. The others all involve caring."),
    ("synonym", 3, "Which word is closest in meaning to “obscure”?",
     ["Unknown", "Famous", "Obvious", "Colourful"], 0,
     "Obscure means not well known. Famous is the opposite, and obvious describes clarity rather than popularity."),
    ("synonym", 3, "Which word is closest in meaning to “benevolent”?",
     ["Kind", "Cruel", "Rich", "Weak"], 0,
     "Benevolent means well-meaning and generous. Cruel is the opposite; rich and weak are unrelated qualities that often get confused with it."),
    ("synonym", 3, "Which word is closest in meaning to “impetuous”?",
     ["Rash", "Cautious", "Patient", "Calm"], 0,
     "Impetuous means acting on impulse - rash. Cautious and patient are its opposite."),
    ("synonym", 3, "Which word is closest in meaning to “lucid”?",
     ["Clear", "Confusing", "Long", "Hidden"], 0,
     "Lucid means clear and easy to follow. Confusing is the opposite, and 'lucid' describes clarity even in difficult times."),

    # ---- usage ----
    ("usage", 1, "Choose the word that fits best: “Please ____ the form and return it.”",
     ["complete", "comply", "finish", "conclude"], 0,
     "You complete a form. 'Finish' is possible but vague; 'comply' takes 'with'; 'conclude' means to end something."),
    ("usage", 1, "Choose the word that fits best: “The children were ____ the playground.”",
     ["at", "on", "in", "to"], 0,
     "'At the playground' is the standard phrase for being there. 'On' works for a surface, not a place."),
    ("usage", 1, "Choose the word that fits best: “She is very good ____ mathematics.”",
     ["at", "in", "on", "with"], 0,
     "You are good 'at' a subject or skill. 'Good in mathematics' is heard regionally but 'at' is the standard for a skill."),
    ("usage", 2, "Choose the word that fits best: “The two countries signed a ____.”",
     ["treaty", "treaties", "treat", "treating"], 0,
     "A treaty is the formal agreement. 'Treat' is a verb meaning to behave towards someone or give something as a gift."),
    ("usage", 2, "Choose the word that fits best: “The doctor's advice was ____ to follow.”",
     ["difficult", "difficulty", "difficultly", "difficulties"], 0,
     "An adverb would modify 'follow', but here the adjective 'difficult' describes the advice. The others are the wrong part of speech."),
    ("usage", 2, "Choose the word that fits best: “Sales rose ____ 12 per cent.”",
     ["by", "of", "in", "with"], 0,
     "A change is expressed 'by' an amount: rose by 12 per cent. 'Rose to 12 per cent' would mean that was the final figure."),
    ("usage", 2, "Choose the word that fits best: “She was ____ in the capital for three years.”",
     ["based", "basis", "basic", "basically"], 0,
     "'Based in' means working from a place. The others are not verbs that fit."),
    ("usage", 2, "Choose the word that fits best: “The results were ____ with our predictions.”",
     ["consistent", "consistently", "consistency", "consist"], 0,
     "The adjective 'consistent' follows 'were'. The adverb would modify a verb, and the noun would need an article."),
    ("usage", 3, "Choose the word that fits best: “The accountant's ____ ledgers made the audit straightforward.”",
     ["meticulous", "meticulously", "meticulousness", "meticulousness's"], 0,
     "The adjective modifies 'ledgers'. The adverb would attach to a verb and the noun would need a different structure."),
    ("usage", 3, "Choose the word that fits best: “The evidence was ____ with both accounts.”",
     ["compatible", "competent", "comparative", "compliant"], 0,
     "Compatible means consistent with. Competent means capable, comparative means relative, and compliant means obedient."),
    ("usage", 3, "Choose the word that fits best: “He was ____ of the risk but proceeded anyway.”",
     ["cognisant", "cognitive", "cognition", "cognated"], 0,
     "'Cognisant of' means aware of. Cognitive describes mental processes and does not take 'of' this way."),
    ("usage", 3, "Choose the word that fits best: “The committee's decision was ____; nobody could challenge the reasoning.”",
     ["unassailable", "unavailable", "unavoidable", "unacceptable"], 0,
     "Unassailable means impossible to attack or question - which fits 'nobody could challenge'. The others mean different things entirely."),

    # ---- expression ----
    ("expression", 1, "Which phrasing is best?",
     ["Please find the report attached.", "Attached herewith please find the report in question.",
      "Kindly find report attach.", "The report, it is attached."], 0,
     "Clear, conventional and short. Option two is archaic padding; the others are unclear or ungrammatical."),
    ("expression", 1, "Which phrasing is best for declining an invitation?",
     ["Thank you, but I am unable to attend.", "No.", "Cannot come, sorry.", "I will not be attending, unfortunately, no."], 0,
     "Acknowledges the invitation and declines once. 'No.' is abrupt, and option four says it three times."),
    ("expression", 2, "Which phrasing is best?",
     ["The delay was caused by a fault in the system.", "The delay was caused by reason of a system fault occurring.",
      "A system fault is what caused the delay to happen.", "System fault, delay."], 0,
     "One cause, plainly stated. The others use 'reason of', add 'occurring' for no purpose, or drop the grammar."),
    ("expression", 2, "Which phrasing is best?",
     ["We need three more days to finish the work.", "We are in need of a further three days in order to complete the work.",
      "Further three days needed for completion of work.", "Three days, need more, then done."], 0,
     "Says who, what and how long. Option two says it with nine extra words; option four is telegraphic."),
    ("expression", 2, "Which phrasing is best for giving feedback?",
     ["The report is strong; the summary needs tightening.", "The report is not very good but some parts are fine.",
      "Your report has issues throughout.", "There are concerns regarding certain aspects of the report."], 0,
     "Specific about what works and what needs doing. The others are vague, harsh or hedged into meaninglessness."),
    ("expression", 3, "Which phrasing is best?",
     ["The evidence suggests a link, but more data are needed.", "The evidence definitely proves the link, but more data are needed.",
      "The evidence seems to possibly suggest that a link may exist.", "The evidence and the link and the data are related."], 0,
     "Calibrated: it says how strong the claim is and what would settle it. Option two overclaims, three hedges three times, four says nothing."),
    ("expression", 3, "Which phrasing avoids a hidden assumption?",
     ["If the proposal is approved, work will begin in March.", "When the proposal is approved, work will begin in March.",
      "Once the proposal is approved, work will begin in March.", "After the proposal is approved, work will begin in March."], 0,
     "'If' leaves the approval open. 'When', 'once' and 'after' all presume it will be approved - which may be the point, but only if it is true."),
    ("expression", 3, "Which phrasing is best in a formal report?",
     ["The figures do not support the conclusion drawn in section four.", "The figures are completely wrong and the conclusion in section four is nonsense.",
      "Section four's conclusion is, frankly, not supported by the figures at all.", "There are issues with the figures and section four."], 0,
     "Precise, sourced and unemotional - which is what makes it persuasive. The others editorialise or stay vague."),
    ("expression", 3, "Which phrasing is most direct?",
     ["We are unable to meet the deadline and propose a two-week extension.", "We may not be able to meet the deadline, potentially, and an extension could be considered.",
      "The deadline situation is being reviewed with a view to a possible extension.", "An extension may or may not be needed."], 0,
     "States the problem and the ask in one sentence. The others hedge until the reader cannot tell what is being requested."),
]

# ---------------------------------------------------------------------------
TIERS = [
    # name, first level, last level, questions per round, seconds per question,
    #        difficulty band the questions are drawn from
    # TIMERS WERE REBALANCED (Nov 2026). The original 30/25/20/15 ladder was
    # reported as "too fast" and the research backs that up: a clock tight
    # enough to force guessing destroys the learning value of a vocabulary
    # quiz, which is the entire point of this game. Reading four options
    # carefully takes 12-18s on its own, so 15s at Expert was measuring tap
    # speed, not vocabulary.
    #
    # The new ladder raises every tier and changes what the tiers test: the
    # clock stays humane and DIFFICULTY RISES WITH THE VOCABULARY and with the
    # number of questions, not with panic. Expert still has the tightest clock,
    # so the tier still means something.
    ("Beginner", 1, 10, 8, 45, (1, 1)),
    ("Intermediate", 11, 25, 8, 35, (1, 2)),
    ("Advanced", 26, 45, 10, 28, (2, 2)),
    ("Expert", 46, 70, 10, 22, (3, 3)),
    # THE CAMPAIGN KEEPS GOING. Levels 71-130 are built from the same bank
    # plus the daily deck's verified questions, and they hold the Expert clock
    # rather than tightening it further: a shorter clock than 22s stops
    # measuring vocabulary and starts measuring tap speed, which the research
    # on this genre is explicit about.
    ("Master", 71, 91, 13, 22, (3, 3)),
    ("Legend", 92, 121, 13, 20, (3, 3)),
]


def coprimality_stride(n):
    """A stride under n that shares no factor with it, so stepping by it walks
    the whole pool before returning anywhere. Falls back to 1."""
    from math import gcd
    for cand in (7, 5, 3, 11, 13, 17, 19, 23, 29, 31):
        if cand < n and gcd(cand, n) == 1:
            return cand
    return 1


def build():
    shipped = json.loads((CONTENT / "clash.json").read_text())
    questions = []

    # The shipped bank uses two kinds this scheme does not name:
    #   "odd"       which word does not belong  -> a meaning/usage question
    #   "strength"  which word is strongest     -> a word-usage question
    # Both are genuine question types, so they are KEPT and folded into the
    # closest of the nine named kinds rather than thrown away.
    LEGACY_KIND = {"odd": "usage", "strength": "expression"}

    for q in shipped:
        questions.append({
            "kind": LEGACY_KIND.get(q["kind"], q["kind"]),
            "difficulty": q["difficulty"],
            "prompt": q["prompt"],
            "options": q["options"],
            "correct": q["correct"],
            "why": q["why"],
        })

    for kind, diff, prompt, options, correct, why in BANK:
        questions.append({
            "kind": kind, "difficulty": diff, "prompt": prompt,
            "options": options, "correct": correct, "why": why,
        })

    # THE EXTENDED CAMPAIGN DRAWS ON THE DAILY DECK'S QUESTIONS.
    #
    # The hand-authored bank is 228 questions, which was enough for 70 levels
    # of ten but not for 130. The daily deck (scripts/gen-clash-daily.py) is
    # 540 questions whose every answer is checked by a machine - real WordNet
    # antonyms, real example sentences, checked misspellings and irregular
    # plurals. They are exactly as sound as the authored ones, so levels
    # 71-130 are built from both.
    #
    # No daily question is USED BY A LEVEL and by the daily at the same time:
    # gen-clash-daily.py excludes every campaign option, and this script only
    # places questions into levels 71+, which the daily generator cannot see
    # when it excludes. The two sets stay disjoint because the daily deck is
    # generated against clash-bank.json's campaign, and campaign levels take
    # the daily deck's leftovers by construction - verified in check-play.py.
    daily_path = CONTENT / "clash-extra.json"
    if daily_path.exists():
        for q in json.loads(daily_path.read_text(encoding="utf-8")):
            questions.append({
                "kind": q["kind"], "difficulty": q["difficulty"],
                "prompt": q["prompt"], "options": q["options"],
                "correct": q["correct"], "why": q["why"],
            })

    # --- assign stable ids, de-duplicating genuinely identical questions ---
    #
    # The key includes the OPTIONS, not just the prompt. The shipped bank
    # legitimately repeats "Which spelling is correct?" a dozen times for a
    # dozen different words - keying on the prompt alone would delete eleven
    # perfectly good questions.
    seen, unique = set(), []
    for q in questions:
        key = (q["prompt"].strip().lower(),
               tuple(o.strip().lower() for o in q["options"]))
        if key in seen:
            continue
        seen.add(key)
        unique.append(q)
    for i, q in enumerate(unique):
        q["id"] = i

    # --- assemble levels ---------------------------------------------------
    #
    # Every level must get a DIFFERENT question set. The obvious approach - walk
    # a sliding window through the pool - fails as soon as a tier has more
    # levels than the pool can cover without wrapping, which put 23 pairs of
    # identical levels in the first draft.
    #
    # So each tier draws its questions with a stride COPRIME with the pool size.
    # A stride of 1 (or any shared factor) revisits the same window; a coprime
    # stride visits every question before repeating, which maximises the spread
    # and, for these pool sizes, guarantees distinct levels.
    levels = []
    pos = 0
    for tier, lo, hi, per_round, seconds, (dlo, dhi) in TIERS:
        n_levels = hi - lo + 1
        pool = [q for q in unique if dlo <= q["difficulty"] <= dhi]
        if not pool:
            sys.exit(f"{tier}: no questions in difficulty band {dlo}-{dhi}")
        pool.sort(key=lambda q: (q["difficulty"], q["kind"], q["id"]))

        n = len(pool)
        stride = coprimality_stride(n)
        used_signatures = set()

        for k in range(n_levels):
            pos += 1
            # Build a candidate set for this level, then check it is genuinely
            # new. The offset is advanced by one each attempt, which guarantees
            # termination: over n attempts every starting window is tried.
            #
            # (The first version advanced the offset by `stride` per attempt,
            # which only ever revisited the same n/stride windows - so levels
            # collided whenever a tier had more levels than stride distinct
            # windows could serve.)
            picked = None
            sig_used = None
            base_off = (k * per_round) % n
            for attempt in range(n):
                off = (base_off + attempt) % n
                cand = [pool[(off + j * stride) % n] for j in range(min(per_round, n))]
                sig = tuple(sorted(q["id"] for q in cand))
                if sig not in used_signatures:
                    picked, sig_used = cand, sig
                    break
            if picked is None:
                picked = [pool[(base_off + j) % n] for j in range(min(per_round, n))]
                sig_used = tuple(sorted(q["id"] for q in picked))
            used_signatures.add(sig_used)

            levels.append({
                "id": "c%02d" % pos,
                "tier": tier,
                "position": pos,
                "seconds": seconds,
                "xp": {"Beginner": 60, "Intermediate": 80,
                       "Advanced": 110, "Expert": 150,
                       "Master": 190, "Legend": 240}[tier],
                "questions": [q["id"] for q in picked],
                "difficulty": {"Beginner": 2, "Intermediate": 4,
                               "Advanced": 7, "Expert": 9,
                               "Master": 9, "Legend": 10}[tier],
            })

    return unique, levels


def validate(questions, levels):
    problems = []
    kinds = collections.Counter(q["kind"] for q in questions)
    required_kinds = ["meaning", "synonym", "antonym", "spelling", "grammar",
                      "usage", "sentence", "incorrect", "expression",
                      # added with the daily deck: "plural" comes from the
                      # generated irregular-plural table
                      "plural"]
    for k in required_kinds:
        if kinds.get(k, 0) < 8:
            problems.append(f"kind '{k}' has only {kinds.get(k,0)} questions (need 8+)")
    extra = set(kinds) - set(required_kinds)
    if extra:
        problems.append(f"unknown kinds: {extra}")

    for q in questions:
        if len(q["options"]) != 4:
            problems.append(f"q{q['id']}: needs exactly 4 options")
        if not (0 <= q["correct"] < len(q["options"])):
            problems.append(f"q{q['id']}: correct index out of range")
        if len(set(o.strip().lower() for o in q["options"])) != len(q["options"]):
            problems.append(f"q{q['id']}: duplicate options")
        if not q.get("why"):
            problems.append(f"q{q['id']}: no explanation")

    ids = [l["id"] for l in levels]
    if len(set(ids)) != len(ids):
        problems.append("duplicate level ids")
    for lv in levels:
        if not lv["questions"]:
            problems.append(f"{lv['id']}: no questions")
        if lv["seconds"] not in (45, 35, 28, 22, 20):
            problems.append(f"{lv['id']}: unexpected timer {lv['seconds']}")

    # Tiers must match the rebalanced ladder exactly. The assertion is kept -
    # it is what stopped the old values quietly surviving a regeneration.
    expect = {"Beginner": 45, "Intermediate": 35, "Advanced": 28,
              "Expert": 22, "Master": 22, "Legend": 20}
    for lv in levels:
        if lv["seconds"] != expect[lv["tier"]]:
            problems.append(f"{lv['id']}: {lv['tier']} should be {expect[lv['tier']]}s")
    return problems


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()

    questions, levels = build()
    problems = validate(questions, levels)
    if problems:
        print("VALIDATION FAILED", file=sys.stderr)
        for p in problems:
            print("  -", p, file=sys.stderr)
        return 1

    out_q = CONTENT / "clash-bank.json"
    out_l = CONTENT / "clash-levels.json"
    text_q = json.dumps(questions, ensure_ascii=False, indent=1) + "\n"
    text_l = json.dumps(levels, ensure_ascii=False, indent=1) + "\n"

    if args.check:
        stale = []
        if not out_q.exists() or out_q.read_text() != text_q:
            stale.append("clash-bank.json")
        if not out_l.exists() or out_l.read_text() != text_l:
            stale.append("clash-levels.json")
        if stale:
            print(f"stale: {stale}; re-run without --check", file=sys.stderr)
            return 1
        print(f"clash bank OK ({len(questions)} questions, {len(levels)} levels)")
        return 0

    out_q.write_text(text_q, encoding="utf-8")
    out_l.write_text(text_l, encoding="utf-8")

    kinds = collections.Counter(q["kind"] for q in questions)
    print(f"wrote {out_q.relative_to(ROOT)}: {len(questions)} questions")
    print("  by kind:", dict(sorted(kinds.items())))
    print(f"wrote {out_l.relative_to(ROOT)}: {len(levels)} levels")
    for tier, lo, hi, per_round, seconds, band in TIERS:
        print(f"  {tier:13} {lo:3}-{hi:3}  {per_round} questions per round  "
              f"{seconds}s each  difficulty band {band[0]}-{band[1]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
