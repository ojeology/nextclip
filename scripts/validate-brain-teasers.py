#!/usr/bin/env python3
"""Validate a staged, versioned question repository; never invent answers.

Semantic matches are *review candidates*, not a claim that two ideas are or
are not original. No production export is performed unless --export is passed.
"""
import argparse
import collections
import difflib
import json
import pathlib
import re
import sys
import unicodedata

ROOT = pathlib.Path(__file__).resolve().parent.parent
DRAFTS = ROOT / 'content/play/brain-teasers'
EXISTING = ROOT / 'assets/detective/data/general-vocab.json'
CATEGORIES = {'lateral','logic','word_teasers','mathematical','pattern','situational','detective_reasoning','riddle','spatial'}
STATUSES = {'draft','reviewed','approved'}
REVIEW_FIELDS = ('answer_check', 'ambiguity_check', 'originality_check')
STOP = {'a','an','the','is','are','was','were','to','of','a','and','or','at','in','on','it','what','which','how','does','do','that','this','for','with','if','you','one'}


def normalized(s):
    s = unicodedata.normalize('NFKC', str(s)).casefold()
    return ' '.join(re.findall(r'[^\W_]+', s, re.UNICODE))


def similarity(a, b):
    """Advisory lexical heuristic; no claim of semantic completeness."""
    a, b = normalized(a), normalized(b)
    if not a or not b: return 0.0
    ta, tb = set(a.split()) - STOP, set(b.split()) - STOP
    jac = len(ta & tb) / len(ta | tb) if ta | tb else 0
    seq = difflib.SequenceMatcher(None, a, b).ratio()
    return max(jac, seq)


def validate(rows, old):
    errors, candidates = [], []
    ids, prompts, concepts = {}, {}, {}
    for q in rows:
        ident = str(q.get('id') or '?')
        def err(msg): errors.append(f'{ident}: {msg}')
        if not re.fullmatch(r'brm-bt-\d{4,}', ident): err('invalid id')
        if ident in ids: err('duplicate id')
        ids[ident] = True
        prompt = q.get('prompt')
        if not isinstance(prompt, str) or not prompt.strip(): err('missing prompt'); continue
        key = normalized(prompt)
        if key in prompts: err('duplicate normalized prompt: ' + prompts[key])
        prompts[key] = ident
        options = q.get('options')
        if not isinstance(options, list) or len(options) != 4 or any(not isinstance(x,str) or not x.strip() for x in options):
            err('must have four nonempty text options')
        else:
            if len({normalized(x) for x in options}) != 4: err('duplicate normalized options')
            idx = q.get('correct')
            if type(idx) is not int or idx < 0 or idx >= len(options): err('correct index outside options')
            elif q.get('answer') != options[idx]: err('answer disagrees with correct option')
        if not isinstance(q.get('explanation'),str) or not q['explanation'].strip(): err('missing explanation')
        if q.get('category') not in CATEGORIES: err('invalid category')
        if type(q.get('difficulty')) is not int or not 1 <= q['difficulty'] <= 5: err('difficulty must be 1–5')
        if q.get('format') != 'single_choice': err('unsupported gameplay format')
        if not isinstance(q.get('accepted_alternatives'),list) or q['accepted_alternatives']:
            err('single-choice questions cannot have typed alternatives')
        if q.get('status') not in STATUSES: err('invalid status')
        if not isinstance(q.get('originality'),str) or not q['originality'].strip(): err('missing originality classification')
        if not isinstance(q.get('usage_history'),str) or not q['usage_history'].strip(): err('missing usage tracking policy')
        concept = q.get('concept_id')
        if not isinstance(concept,str) or not concept: err('missing concept id')
        elif concept in concepts: err('duplicate concept id: ' + concepts[concept])
        else: concepts[concept] = ident
        review = q.get('review',{})
        if q.get('status') == 'approved':
            if q.get('originality') != 'original_reviewed': err('approved item requires reviewed originality')
            if not isinstance(review,dict) or not all(review.get(x) == 'passed' for x in REVIEW_FIELDS) or not review.get('reviewer'):
                err('approved item requires passed checks and identified reviewer')
    old_by_prompt = {normalized(q.get('prompt','')):str(q.get('id','existing')) for q in old}
    for q in rows:
        k = normalized(q.get('prompt',''))
        if k and k in old_by_prompt: errors.append(str(q.get('id'))+': exact existing-bank duplicate: '+old_by_prompt[k])
    # A review queue; this detects some similar wordings, not all similar ideas.
    combined = [(q.get('id','?'),q.get('prompt',''),False) for q in rows] + [(q.get('id','existing'),q.get('prompt',''),True) for q in old]
    for i,(ida,a,old_a) in enumerate(combined):
        if old_a: break
        for idb,b,_ in combined[i+1:]:
            if similarity(a,b) >= .83 and normalized(a) != normalized(b):
                candidates.append({'a':ida,'b':idb,'score':round(similarity(a,b),3)})
    return errors,candidates


def main():
    p=argparse.ArgumentParser();p.add_argument('--export',type=pathlib.Path,help='write approved entries only, outside the source bank')
    args=p.parse_args(); rows=[]
    for f in sorted(DRAFTS.glob('*.json')):
        data=json.loads(f.read_text(encoding='utf-8'))
        if not isinstance(data,list): raise ValueError(f'{f}: expected a list')
        rows.extend(data)
    old=json.loads(EXISTING.read_text(encoding='utf-8'))
    errors,candidates=validate(rows,old)
    print(json.dumps({'existing_clash_questions':len(old),'new_total':len(rows),'status':dict(collections.Counter(q.get('status') for q in rows)),'categories':dict(collections.Counter(q.get('category') for q in rows)),'difficulty':dict(sorted(collections.Counter(q.get('difficulty') for q in rows).items())),'errors':errors,'similarity_review_candidates':candidates,'similarity_warning':'Lexical candidates are not a semantic or originality guarantee.'},indent=2))
    if errors: return 1
    if args.export:
        approved=[q for q in rows if q['status']=='approved']
        if not approved:
            print('No approved questions: refusing to export an empty production bank.',file=sys.stderr); return 2
        out=[{'id':q['id'],'prompt':q['prompt'],'options':q['options'],'correct':q['correct'],'why':q['explanation'],'explanation':q['explanation'],'kind':q['category'],'category':q['category'],'difficulty':q['difficulty'],'concept_id':q['concept_id'],'status':'approved'} for q in approved]
        args.export.parent.mkdir(parents=True,exist_ok=True)
        args.export.write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    return 0
if __name__ == '__main__': sys.exit(main())
