#!/usr/bin/env python3
"""Apply the approved publication record cleanup after the normal site build.
Fail closed when a page structure, notice or ad placement differs from the reviewed template.
"""
import json,re,html,sys
from html.parser import HTMLParser
from pathlib import Path

VOID={'area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'}
class Node:
 def __init__(self,tag,attrs,start,end,parent):self.tag=tag;self.attrs=dict(attrs);self.start=start;self.startend=end;self.end=end;self.parent=parent;self.children=[]
 def classes(self):return set(self.attrs.get('class','').split())
class Parser(HTMLParser):
 def __init__(self,text):
  super().__init__(convert_charrefs=False);self.text=text;self.lines=[0];self.stack=[];self.nodes=[]
  for m in re.finditer('\n',text):self.lines.append(m.end())
  self.feed(text)
 def position(self):
  line,col=self.getpos();return self.lines[line-1]+col
 def handle_starttag(self,tag,attrs):
  start=self.position();end=start+len(self.get_starttag_text());p=self.stack[-1] if self.stack else None;n=Node(tag,attrs,start,end,p);self.nodes.append(n)
  if p:p.children.append(n)
  if tag not in VOID:self.stack.append(n)
 def handle_startendtag(self,tag,attrs):
  self.handle_starttag(tag,attrs)
  if tag not in VOID:self.stack.pop()
 def handle_endtag(self,tag):
  for i in range(len(self.stack)-1,-1,-1):
   if self.stack[i].tag==tag:
    x=self.stack[i];j=self.text.find('>',self.position());x.end=j+1;del self.stack[i:];return
 def find(self,fn):return [n for n in self.nodes if fn(n)]

def one(items,label):
 if len(items)!=1:raise ValueError(label+' expected one got '+str(len(items)))
 return items[0]
def raw(t,n):return t[n.start:n.end]
def desc(n,root):
 while n:
  if n is root:return True
  n=n.parent
 return False

def transform(text,info):
 p=Parser(text); main=one(p.find(lambda n:n.tag=='main' and n.attrs.get('id')=='main'),'main')
 wrapper=one([n for n in main.children if n.tag=='div' and 'wrap' in n.classes()],'wrapper')
 hero=one([n for n in wrapper.children if n.tag=='section' and 'page-hero' in n.classes()],'hero')
 docket=one([n for n in wrapper.children if n.tag=='section' and 'docket-section' in n.classes()],'docket')
 quick=one([n for n in wrapper.children if n.tag=='div' and 'two-col' in n.classes()],'quick')
 detail=one([n for n in wrapper.children if n.tag=='section' and 'section' in n.classes() and any(desc(a,n) for a in p.nodes if a.tag=='aside' and 'adband-display-mid' in a.classes())],'detail')
 mid=one(p.find(lambda n:n.tag=='aside' and 'adband-display-mid' in n.classes() and desc(n,detail)),'mid ad')
 notice=one(p.find(lambda n:n.tag=='div' and 'notice' in n.classes() and desc(n,quick)),'experience notice')
 safety=one(p.find(lambda n:n.tag=='div' and 'notice' in n.classes() and desc(n,detail)),'safety notice')
 steps=one(p.find(lambda n:n.tag=='ol' and 'steps' in n.classes() and desc(n,detail)),'generic pitch advice')
 next_links=one(p.find(lambda n:n.tag=='p' and 'pitch-next' in n.classes() and desc(n,detail)),'guides')
 tracker=one(p.find(lambda n:n.tag=='a' and n.attrs.get('href','').startswith('/writers/tracker/?add=') and desc(n,detail)),'pitch tracker')
 if 'Research only' not in raw(text,notice):raise ValueError('Unexpected experience box; do not alter it')
 esc=lambda x:html.escape(x,quote=True)
 source=esc(info['source']);name=esc(info['name']);description=esc('Submission details for '+info['name']+'. Confirm current terms with the publisher.')
 link=f'<a href="{source}" target="_blank" rel="noopener noreferrer">publisher’s guidelines</a>'
 hero_html=f'<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Writing opportunity</p><h1>{name}</h1><p>Selected submission details from the publisher’s guidelines. Confirm the latest terms before submitting.</p><p>Source and current terms: {link}</p></section>'
 labels=['Payment','Length','Who can submit','Reading period','Response time','Simultaneous submissions','AI policy','Rights','Experience']
 rr=[]
 for label in labels:
  v=info['fields'].get(label)
  if not v or v.startswith('Not verified;'): val=f'Not verified; see the {link}.';cl=' gap'
  else:val=esc(v);cl=''
  rr.append(f'<div class="docket-row{cl}"><dt>{esc(label)}</dt><dd><b>{val}</b></dd></div>')
 docket_html='<section class="section docket-section" id="docket"><div class="docket"><h2>The docket</h2><p class="docket-lede">Publisher-sourced details. Unverified fields are explicitly marked; follow the official guidelines for the complete terms.</p><dl>'+''.join(rr)+'</dl></div></section>'
 quick_html='<div class="wrap two-col"><div>'+raw(text,notice)+'</div></div>'
 detail_html='<section class="section"><div class="prose">'+raw(text,mid)+f'<h2>Official guidelines</h2><p>Read the {link} for full, current submission requirements and any exceptions.</p>'+raw(text,safety)+'<h2>General pitching advice</h2><p>This is BRYME’s general advice, not the publisher’s requirements. Follow the official guidelines if they differ or a step is not relevant.</p>'+raw(text,steps)+raw(text,next_links)+'<p>'+raw(text,tracker)+'</p></div></section>'
 # These three are manuscript-submission journals, not general pitch desks.
 # Keep the tracker destination; remove advice that could instruct a pitch.
 manuscript=info['url'].rstrip('/').split('/')[-1] in {'guernica','the-forge-literary-magazine','litmag-online'}
 if manuscript:
  tracker_html=raw(text,tracker).replace('Track this pitch','Track this submission')
  detail_html=('<section class="section"><div class="prose">'+raw(text,mid)+f'<h2>Official guidelines</h2><p>Read the {link} for current submission requirements and any exceptions.</p>'+raw(text,safety)+'<h2>Before submitting</h2><p>Read the publisher’s current instructions and use its specified submission method. The publisher’s requirements take priority over general advice.</p><p>'+tracker_html+'</p></div></section>')
 replacements=[(hero.start,hero.end,hero_html),(docket.start,docket.end,docket_html),(quick.start,quick.end,quick_html),(detail.start,detail.end,detail_html)]
 trust=one(p.find(lambda n:n.tag=='div' and 'trust-actions-head' in n.classes()),'trust heading')
 trust_p=one([n for n in trust.children if n.tag=='p'],'trust check date')
 replacements.append((trust_p.start,trust_p.end,'<p>BRYME publishes its working, not just its conclusions. Selected fields are based on the linked source; gaps are marked not verified.</p>'))
 title=one(p.find(lambda n:n.tag=='title'),'title');replacements.append((title.start,title.end,f'<title>{name}: submission guidelines | BRYME</title>'))
 for n in p.find(lambda n:n.tag=='meta' and (n.attrs.get('name') in {'description','twitter:description','twitter:title'} or n.attrs.get('property') in {'og:description','og:title'})):
  key='name' if n.attrs.get('name') else 'property';v=n.attrs[key];content=esc(info['name']+': submission guidelines | BRYME') if v.endswith('title') else description
  replacements.append((n.start,n.end,f'<meta {key}="{v}" content="{content}">'))
 for n in p.find(lambda n:n.tag=='script' and n.attrs.get('type')=='application/ld+json'):
  try:j=json.loads(text[n.startend:n.end-len('</script>')])
  except Exception:continue
  if j.get('@type')=='Article':
   j['headline']=info['name']+': submission guidelines';j['description']='Submission details for '+info['name']+'. Confirm current terms with the publisher.';j.pop('datePublished',None);j.pop('dateModified',None)
   replacements.append((n.start,n.end,'<script type="application/ld+json">'+json.dumps(j,ensure_ascii=False,separators=(',',':')).replace('</','<\\/')+'</script>'))
 for start,end,new in sorted(replacements,reverse=True):text=text[:start]+new+text[end:]
 if manuscript:
  pp=Parser(text); changes=[]
  for n in pp.nodes:
   if n.tag=='a' and 'path-card' in n.classes() and n.attrs.get('href','').startswith('/writers/guides/how-to-write-a-pitch/'):
    changes.append((n.start,n.end,''))
   elif n.tag=='a' and 'path-card' in n.classes() and 'before you pitch' in raw(text,n):
    card=raw(text,n).replace('before you pitch','before you submit')
    card=re.sub(r'href="[^"]*"', 'href="'+esc(info['source'])+'"',card,count=1)
    changes.append((n.start,n.end,card))
  for start,end,new in sorted(changes,reverse=True):text=text[:start]+new+text[end:]
 if info['url'].endswith('/rest-of-world-2/'):text=text.replace('publisher’s guidelines','publisher’s website').replace('publisher’s website for full, current submission requirements','publisher’s website for current submission information')
 if info['url'].endswith('/litmag-online/'):text=text.replace('<h2>Before submitting</h2>', '<p>The publisher’s <a href="https://litmag.submittable.com/submit" target="_blank" rel="noopener noreferrer">submission portal</a> lists different rates and response timing from its website; confirm the current terms.</p><h2>Before submitting</h2>',1)
 return text
def main():
 root=Path(__file__).resolve().parents[1]
 data=json.loads((root/'scripts'/'next-wave-records.json').read_text(encoding='utf8'))
 pending={}
 for slug,info in data.items():
  dest=root/'public'/'writers'/'writing'/slug/'index.html'
  pending[dest]=transform(dest.read_text(encoding='utf8'),info)
 for dest,content in pending.items():dest.write_text(content,encoding='utf8')
 print(f'Approved publication record wave: updated {len(pending)} pages')

if __name__=='__main__':main()
