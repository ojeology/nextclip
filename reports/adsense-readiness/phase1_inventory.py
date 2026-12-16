#!/usr/bin/env python3
"""Read-only Phase 1 route and asset inventory. No ad, site, or content changes."""
from concurrent.futures import ThreadPoolExecutor
from collections import Counter, defaultdict
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit, urldefrag
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from pathlib import Path
import csv, json, re, hashlib, xml.etree.ElementTree as ET
R=Path(__file__).resolve().parents[2]; P=R/'public'; O=R/'reports/adsense-readiness'; BASE='https://thebryme.com'; NS={'x':'http://www.sitemaps.org/schemas/sitemap/0.9'}
class Page(HTMLParser):
 def __init__(self):
  super().__init__(convert_charrefs=True); self.title=[];self.desc=[];self.canon=[];self.robots=[];self.h1=[];self.links=[];self.assets=[];self.schemas=[];self.mains=[];self.tag='';self.titleon=False;self.h1on=False;self.scripton=False;self.main=0;self.buf=''
 def handle_starttag(self,t,a):
  a=dict(a)
  if t=='title': self.titleon=True;self.title.append('')
  if t=='h1': self.h1on=True;self.h1.append('')
  if t=='main':self.main+=1
  if t=='meta' and a.get('name','').lower()=='description':self.desc.append(a.get('content',''))
  if t=='meta' and a.get('name','').lower()=='robots':self.robots.append(a.get('content',''))
  if t=='link' and 'canonical' in a.get('rel','').lower().split():self.canon.append(a.get('href',''))
  if t=='a' and a.get('href'):self.links.append(a['href'])
  if t in ('script','img','source','link'):
   x=a.get('src') or (a.get('href') if t=='link' and any(v in a.get('rel','').lower().split() for v in ('stylesheet','icon','preload')) else '')
   if x:self.assets.append(x)
  if t=='script' and a.get('type','').lower()=='application/ld+json':self.scripton=True;self.buf=''
 def handle_data(self,d):
  if self.titleon:self.title[-1]+=d
  if self.h1on:self.h1[-1]+=d
  if self.scripton:self.buf+=d
  if self.main and not self.scripton:self.mains.append(d)
 def handle_endtag(self,t):
  if t=='title':self.titleon=False
  if t=='h1':self.h1on=False
  if t=='main' and self.main:self.main-=1
  if t=='script' and self.scripton:
   try:self.schemas.append(json.loads(self.buf))
   except Exception:self.schemas.append('INVALID')
   self.scripton=False
 def clean(self,l):return [' '.join(x.split()) for x in l]
def category(p):
 if p=='/':return 'Homepage'
 if p.startswith('/play/detective/'):return 'Detective games and investigations'
 if p.startswith('/play/'):return 'Games and support'
 if p.startswith('/writers/writing/') and p!='/writers/writing/':return 'Individual publication pages'
 if p.startswith('/writers/articles/'):return 'Articles and topics'
 if p.startswith(('/writers/guides/','/writers/learn/')):return 'Writing guides'
 if p.startswith('/writers/tools/'):return 'Browser tools'
 if p in ('/about/','/writers/about/','/writers/contact/'):return 'About and contact'
 if p in ('/privacy/','/writers/privacy/','/writers/terms/','/writers/copyright/','/writers/editorial-policy/','/writers/corrections/','/writers/disclosure/','/writers/disclaimer/'):return 'Legal and policies'
 if p.startswith(('/writers/writing/','/writers/writing-opportunities/','/writers/catalogue/')):return 'Publication directories'
 if p.startswith('/writers/'):return 'Writers and support'
 return 'Utility and supporting pages'
def get(u):
 try:
  with urlopen(Request(u,headers={'User-Agent':'Mozilla/5.0 (compatible; BRYME-Phase1-Audit/1.0)'}),timeout=22) as r:return r.status,r.geturl(),r.read(1600000).decode('utf-8','replace')
 except HTTPError as e:return e.code,e.geturl(),''
 except Exception as e:return 0,u,str(e)[:160]
def route(f):
 rel=f.relative_to(P).as_posix()
 return '/'+(rel[:-10] if rel.endswith('index.html') else rel)
def normal(u):
 p=urlsplit(u).path
 if p.endswith('/index.html'):p=p[:-10]
 return p
sroot=ET.fromstring((P/'writers/sitemap.xml').read_text()); sm={x.text for x in sroot.findall('.//x:url/x:loc',NS)}
files=sorted(P.rglob('*.html')); maps={route(p):p for p in files}; maps.setdefault('/play/detective/legacy/',None); incoming=Counter(); parsed={}; external=Counter()
for path,f in maps.items():
 pg=Page();pg.feed(f.read_text(encoding='utf8',errors='replace') if f else '');parsed[path]=pg
 for link in pg.links:
  u=urljoin(BASE+path,link); parts=urlsplit(u)
  if parts.scheme not in ('http','https'):continue
  if parts.netloc in ('thebryme.com','www.thebryme.com'):incoming[normal(u)]+=1
  else:external[urldefrag(u)[0]]+=1

def run(item):
 path,f=item; url=BASE+path; status,final,html=get(url); live=Page()
 if status==200:
  try:live.feed(html)
  except Exception:pass
 local=parsed[path]; title=live.clean(live.title);desc=live.clean(live.desc);h1=live.clean(live.h1);robots=live.robots; canon=live.canon
 broken=[]
 for src in local.assets:
  u=urljoin(url,src);parts=urlsplit(u)
  if parts.netloc in ('thebryme.com','www.thebryme.com'):
   dest=P/parts.path.lstrip('/')
   if not dest.is_file():broken.append(parts.path)
 w=len(re.findall(r"\b[\w'-]+\b",' '.join(live.mains)))
 return {'url':url,'classification':category(path),'status':status,'final_url':final,'title':' | '.join(title),'description':' | '.join(desc),'canonical':' | '.join(canon),'h1':' | '.join(h1),'robots':' | '.join(robots),'in_sitemap':url in sm,'should_index':'yes' if url in sm else 'review; not in allowlisted sitemap','substantial_unique_content':'not assessed; human review required','approx_main_words':w,'inbound_local_links':incoming[path],'structured_data_blocks':len(live.schemas),'invalid_jsonld':sum(x=='INVALID' for x in live.schemas),'broken_local_assets':' | '.join(sorted(set(broken))),'local_file':str(f.relative_to(R)) if f else '[absent from local public artifact]'}
rows=[]
with ThreadPoolExecutor(max_workers=4) as x:
 for n,row in enumerate(x.map(run,maps.items()),1):
  rows.append(row)
  if n%100==0:print(n,'/',len(maps),flush=True)
with (O/'ROUTE-INVENTORY.csv').open('w',newline='',encoding='utf8') as f:
 w=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator="\n");w.writeheader();w.writerows(rows)
(O/'ROUTE-INVENTORY.json').write_text(json.dumps(rows,indent=2,ensure_ascii=False))
(O/'EXTERNAL-LINKS-UNIQUE.csv').write_text('url,occurrences\n'+''.join('"'+u.replace('"','""')+'",'+str(n)+'\n' for u,n in external.most_common()),encoding='utf8')
indexed=[r for r in rows if r['in_sitemap']]; desc=defaultdict(list);titles=defaultdict(list)
for r in indexed:desc[r['description'].casefold()].append(r['url']);titles[r['title'].casefold()].append(r['url'])
summary={'html_files':len(files),'known_live_routes_checked':len(rows),'sitemap_urls_local':len(sm),'sitemap_rows_matched':len(indexed),'status':dict(Counter(r['status'] for r in rows)),'categories':dict(Counter(r['classification'] for r in rows)),'sitemap_live_status':dict(Counter(r['status'] for r in indexed)),'sitemap_noindex':[r['url'] for r in indexed if 'noindex' in r['robots'].lower()],'sitemap_redirects':[r['url'] for r in indexed if r['url']!=r['final_url']],'sitemap_missing_titles':sum(not r['title'] for r in indexed),'sitemap_missing_descriptions':sum(not r['description'] for r in indexed),'sitemap_missing_canonicals':sum(not r['canonical'] for r in indexed),'duplicate_title_groups':sum(len(v)>1 for k,v in titles.items() if k),'duplicate_description_groups':sum(len(v)>1 for k,v in desc.items() if k),'invalid_jsonld_pages':sum(r['invalid_jsonld']>0 for r in rows),'local_asset_references_unresolved_pages':sum(bool(r['broken_local_assets']) for r in rows),'no_inbound_local_links':sum(r['inbound_local_links']==0 for r in rows),'unique_external_targets':len(external),'below_300_sitemap_pages':sum(r['approx_main_words']<300 for r in indexed),'excluded_sources':'Dynamic/parameter URLs, arbitrary aliases and direct asset URLs are not exhaustively enumerated. Word count is an approximate heuristic, not an assessment of quality.'}
(O/'INVENTORY-SUMMARY.json').write_text(json.dumps(summary,indent=2));print(json.dumps(summary,indent=2),flush=True)
