#!/usr/bin/env python3
"""REVIEW ONLY: fail closed then apply 61 reviewed combined-page candidates."""
import json,hashlib
from pathlib import Path
root=Path(__file__).resolve().parents[1];pending=[]
for r in json.loads((root/'scripts/combined-review-manifest.json').read_text()):
 target=root/'public/writers/writing'/r['slug']/'index.html';source=root/'scripts/combined-snapshots-review'/(r['slug']+'.html');old=target.read_bytes();new=source.read_bytes()
 if hashlib.sha256(old).hexdigest()!=r['current_sha256']:raise ValueError('Unexpected current page '+r['slug'])
 if hashlib.sha256(new).hexdigest()!=r['candidate_sha256']:raise ValueError('Candidate hash mismatch '+r['slug'])
 pending.append((target,new))
for target,new in pending:target.write_bytes(new)
print('REVIEW ONLY combined candidate:',len(pending),'pages')
