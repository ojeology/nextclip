#!/usr/bin/env python3
"""Conservative external link HEAD probe: results are leads, not proof of breakage."""
from concurrent.futures import ThreadPoolExecutor
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from collections import Counter
from pathlib import Path
import csv,json
p=Path(__file__).resolve().parent
with (p/'EXTERNAL-LINKS-UNIQUE.csv').open() as f: links=list(csv.DictReader(f))
def check(row):
 u=row['url'];out={'url':u,'occurrences':row['occurrences'],'method':'HEAD','status':0,'final_url':'','note':''}
 try:
  with urlopen(Request(u,method='HEAD',headers={'User-Agent':'Mozilla/5.0 (compatible; BRYME-Link-Audit/1.0)'}),timeout=8) as r:out['status']=r.status;out['final_url']=r.url
 except HTTPError as e:out['status']=e.code;out['final_url']=e.url;out['note']='HTTP error; confirm manually; bot restrictions may apply'
 except Exception as e:out['note']=type(e).__name__+': '+str(e)[:100]
 return out
with ThreadPoolExecutor(max_workers=6) as ex: rows=list(ex.map(check,links))
with (p/'EXTERNAL-LINKS-HEAD.csv').open('w',newline='') as f:
 w=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator="\n");w.writeheader();w.writerows(rows)
print('unique external URLs',len(rows),'statuses',dict(Counter(x['status'] for x in rows)))
