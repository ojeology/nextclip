/* Case 002: independent save and story, shared question and speech engines. */
(function(root){'use strict';
var KEY='bryme-detective-case-002-v1';
var S=[
 {id:'ada',name:'Ada Okonkwo',role:'Gallery curator',hook:'She knows the collection and the evening’s schedule.',initial:'A',round1:[
  ['ada1','What happened tonight?','The Lagos Star was the centrepiece of our charity preview. At eight twenty-four, I found its display case open and the diamond gone.'],
  ['ada2','Where were you when the gallery camera went dark?','In the archive, checking a loan agreement. The archive camera recorded me entering at eight ten and leaving at eight eighteen.'],
  ['ada3','What do you know about the alarm?','The gallery camera and display alarm were switched to maintenance mode at eight twelve. The control is in the restoration workshop.']]},
 {id:'emeka',name:'Emeka Nwosu',role:'Security guard',hook:'His badge appears in the maintenance log.',initial:'E',round1:[
  ['emeka1','Why is your badge in the log?','At eight oh five Zainab borrowed my badge to reach the loading bay. Hers had stopped working. She gave it back just before eight twenty.'],
  ['emeka2','Where were you at eight twelve?','In the security room with Femi. He was recording a live interview about the exhibition from eight ten until eight eighteen.'],
  ['emeka3','When did you notice the theft?','Ada called me to the display at eight twenty-four. The case was open, the diamond was gone, and the alarm was silent.']],round2:[
  ['emeka4','Could someone else have used your badge?','Yes. A badge records the badge, not the person holding it. I lent mine to Zainab; the system cannot tell which of us carried it.'],
  ['emeka5','What happened to the outgoing crate?','The loading record shows Zainab signed and sealed it at eight twenty-two. I kept it in the locked loading room until the police arrived.']]},
 {id:'zainab',name:'Zainab Bello',role:'Restoration specialist',hook:'Only her workshop has the maintenance switch.',initial:'Z',round1:[
  ['zainab1','Where were you during the outage?','In my workshop, repairing a seal on a transport crate. The camera switch is there, but I did not take the diamond.'],
  ['zainab2','Did you borrow Emeka’s badge?','Yes. My own badge had failed, and I needed the loading bay. I returned his before eight twenty.'],
  ['zainab3','What did you send to the loading room?','A sealed crate of conservation supplies. I signed it out at eight twenty-two. No one should have opened it.']],round2:[
  ['zainab4','What colour was the wax on your seal?','Blue. I used blue wax on the crate, and I never touched red sealing wax that evening.'],
  ['zainab5','Why does the maintenance log use Emeka’s badge?','I cannot explain the log. A badge can be borrowed, but that does not mean I opened the display.']]},
 {id:'femi',name:'Femi Adewale',role:'Arts reporter',hook:'His live recording could settle the timeline.',initial:'F',round1:[
  ['femi1','What were you recording?','A live interview with Emeka in the security room. The uncut recording runs from eight ten to eight eighteen, and we are both visible throughout.'],
  ['femi2','Did you notice anything afterwards?','At eight twenty-two I saw Zainab sealing a crate. There was red wax on her glove. I remember because it marked the edge of my notebook.'],
  ['femi3','Could you enter the workshop?','No. I had a guest pass, not workshop access. The access record shows I never entered the workshop or the loading bay.']],round2:[
  ['femi4','Can the recording be checked?','Yes. The gallery has the original uncut broadcast, including the time. I stayed with Emeka the whole eight minutes.'],
  ['femi5','What did police find on the crate?','They photographed its intact red wax seal before opening it. The seal bears Zainab’s distinctive Z B stamp, and a scan shows the diamond inside.']]},
 {id:'teni',name:'Teni Ajayi',role:'Gallery assistant',hook:'He was at the front desk when the camera failed.',initial:'T',round1:[
  ['teni1','Where were you during the outage?','At the front desk from eight ten until eight eighteen. That camera was not affected; police checked its recording.'],
  ['teni2','Did you see the curator?','Ada went into the archive at eight ten. The archive camera shows her leaving at eight eighteen, after the gallery camera came back.'],
  ['teni3','What did you see at the display?','Earlier, the diamond was under glass. After Ada called security at eight twenty-four, the case was open and the stone had disappeared.']]}
];
/* Character context is fictional background, not a verdict. Opening
 * statements are taken verbatim from the actual interviews below. */
var INTRO={
 ada:{background:'Ada Okonkwo is the gallery curator and the person responsible for the exhibition. She has spent months arranging the charity preview, working with lenders, staff and the restoration specialist to prepare the Lagos Star for display. Tonight should have been a proud moment for her and the gallery. Instead, she is the person who discovers that the diamond is missing.',statement:'ada1'},
 emeka:{background:'Emeka Nwosu is the security guard on duty at the gallery. He knows the building’s security routines and is trusted to help staff reach restricted areas. Preparing for the preview meant balancing the needs of visitors, reporters and colleagues. Now the detective needs to understand his movements and what the security records can actually establish.',statement:'emeka3'},
 zainab:{background:'Zainab Bello is a restoration specialist who works with the gallery to care for objects and prepare them for transport. Her workshop contains equipment used during maintenance. With the charity preview underway, she was also dealing with a transport crate. The detective must listen to her account and check it against the available records, not treat her access as proof of guilt.',statement:'zainab1'},
 femi:{background:'Femi Adewale is an arts reporter covering the charity preview. He is not a member of the gallery staff; he came to report on the exhibition and speak with the people protecting it. His work brought him into contact with Emeka during the evening. He may have a useful record of events, but the detective still needs to check what that record shows.',statement:'femi1'},
 teni:{background:'Teni Ajayi is the gallery assistant, helping the curator and visitors during the busy preview. He knows the front desk and the day-to-day routines of the gallery, but he is not responsible for its security system. The missing diamond has turned an ordinary evening at work into a police investigation. The detective needs to hear what he observed from his own position.',statement:'teni1'}
};
var BY={};S.forEach(function(x){x.portrait='/assets/detective/portraits/aurelia-'+x.id+'.webp';x.background=INTRO[x.id].background;x.introduction=x.round1.filter(function(q){return q[0]===INTRO[x.id].statement})[0];BY[x.id]=x});
var comparisons={
 compare1:[
  {ids:['ada2','teni2'],ask:'What independently places Ada away from the gallery during the camera outage?',opts:['The archive camera records her there from 8:10 to 8:18.','Teni saw her enter, but no evidence covers when she left.','The gallery camera recorded her in the archive.'],correct:0,why:'The archive recording covers the 8:12 outage, and Teni describes the same timing.'},
  {ids:['teni1','femi1'],ask:'What does Teni say can check his location?',opts:['The unaffected front-desk recording.','The archive camera, which recorded only Ada.','Emeka’s badge log, which does not identify its holder.'],correct:0,why:'The front-desk camera continued recording and police checked it.'}
 ],
 compare2:[
  {ids:['emeka2','femi4'],ask:'What do these accounts say about the 8:12 outage?',opts:['The uncut recording places Femi and Emeka together in the security room.','The recording places Emeka there but does not show Femi.','The recording starts after the outage ends.'],correct:0,why:'Femi’s uncut recording shows both men in the security room throughout the outage.'},
  {ids:['zainab4','femi5'],ask:'What contradicts Zainab’s account of the crate?',opts:['She said the wax was blue, but police documented an intact red seal with her stamp.','The red wax was seen on a glove but the seal was never photographed.','Her account matches the photographed seal, but not the time.'],correct:0,why:'The photographed red seal and scan can be checked against her statement.'}
 ]
};
var caseQuestions=[
 ['A key card appears in an access log. What can the log establish on its own?','The card was used, not necessarily who held it','Its registered owner definitely used it','The camera recorded the cardholder','The card was not borrowed'],
 ['A camera records someone in a room from 8:10 to 8:18. Which time is covered by that recording?','8:12','8:09','8:19','8:24'],
 ['A witness says an event happened at 8:20. A reliable clock records it at 8:22. What is the difference?','Two minutes','One minute','Four minutes','Twenty-two minutes'],
 ['Two independent records agree on a time. What is the safest conclusion?','The time is better supported, but other evidence still matters','Every part of both accounts is proved','Either record must be forged','The time cannot be checked'],
 ['The diamond was discovered missing at 8:24. What does that alone prove about the theft time?','It happened no later than discovery','It happened exactly at 8:24','It happened at 8:12','It happened before the gallery opened'],
 ['A witness recalls blue wax and a photo shows red wax on the same intact seal. What should a detective examine?','The contradiction between the account and the photo','Only the witness’s occupation','The colour of the gallery walls','Whether the witness likes blue'],
 ['A clock runs three minutes fast and reads 8:15. What is the actual time?','8:12','8:18','8:13','8:11'],
 ['An unbroken recording runs for eight minutes from 8:10. When does it end?','8:18','8:16','8:20','8:28'],
 ['A witness had access to a room. What does access alone establish?','The witness could enter, not that they committed a theft','The witness necessarily took the diamond','The witness was inside at the critical time','No one else could enter'],
 ['A record says a crate was signed out at 8:22. What further evidence would best check its contents?','A scan or inspection of the crate','The signer’s job title alone','A guest list from the previous week','The colour of the sign-out pen']
].map(function(q,i){return {id:'aurelia-reasoning-'+i,kind:'case',prompt:q[0],options:q.slice(1),correct:0,why:'Best answer: '+q[1]+'.'};});
var story='On a rain-soaked evening in Lagos, guests gather for a charity preview. Its centrepiece is the Lagos Star. At 8:24, curator Ada Okonkwo discovers the display case open and the diamond gone. Five people remain inside: Ada the curator, Emeka the security guard, Zainab the restoration specialist, Femi the arts reporter, and Teni the gallery assistant. Detective, listen to every account. A badge, a silent camera and a sealed crate may tell different stories.';
var confession='My conservation business was drowning in debt. I thought I could sell the diamond before anyone noticed. I borrowed Emeka’s badge, used it to put the display alarm and gallery camera into maintenance mode from my workshop, and opened the case. I hid the stone in a crate and sealed it with my own red wax. I hoped the badge log would make Emeka look responsible. I lied about the wax because I knew it could be traced to me. He did nothing wrong.';
var STORY_CHAPTERS={
 first:{title:'Chapter 1 · Two people, two worries',lines:[
  'The last first interview ends, and the gallery falls quiet. Behind the barriers, Ada watches the empty case. A charity evening meant to celebrate the collection has become a missing-diamond investigation.',
  'The detective’s enquiries reveal that Zainab’s conservation business is in debt. She has moved into a small rented room to cut her expenses and is behind on the workshop rent. Emeka has money worries too: he recently asked for a pay advance to help cover his mother’s medical bills.',
  'Both had reasons to need money, but hardship is not evidence of theft. Femi’s recording, Teni’s front-desk account and Ada’s timeline may matter more. The detective turns back to the words in the notebook, determined to separate suspicion from proof.'
 ]},
 second:{title:'Chapter 2 · A badge is not a person',lines:[
  'After the follow-up interviews, three accounts remain on the desk. Emeka says someone borrowed his badge. Femi says his uncut recording shows where he and Emeka were when the gallery camera went dark. Zainab describes the crate she sent to the loading room.',
  'Outside, the rain continues. Emeka is frightened that the badge log will cost him his job just when his family needs his wages. Zainab insists she did not steal the diamond. The detective knows that a badge can open a door without proving who carried it.',
  'The crate, its seal and the recording can be checked. Before drawing a conclusion, the detective puts the statements next to the independent evidence.'
 ]}
};
var state,bank=[],generation=0,storage=true,introVoice=null,endingVoice=null,endingStatus=null;
function initial(){return {version:1,phase:'intro',answers:{},unlock:{},notes:{},created:Date.now()};}
function load(){try{var x=JSON.parse(localStorage.getItem(KEY)||'null');state=x&&x.version===1&&x.answers&&x.unlock&&x.notes?x:initial();}catch(e){state=initial();storage=false;}}
function save(){try{localStorage.setItem(KEY,JSON.stringify(state));if(state.phase==='ending'&&root.BRYMEProgress)root.BRYMEProgress.markSecond();}catch(e){storage=false;}}
function el(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function rootEl(){return document.getElementById('aurelia-root');}
function stopEndingVoice(message){if(endingVoice){try{endingVoice.stop()}catch(e){}endingVoice=null;}if(endingStatus){document.querySelectorAll('.au-end-line.is-narrating').forEach(function(p){p.classList.remove('is-narrating')});if(message)endingStatus.textContent=message;}}
function clear(){generation++;stopEndingVoice();endingStatus=null;document.documentElement.setAttribute('data-ad-hold','on');if(introVoice){try{introVoice.stop()}catch(e){}introVoice=null;}if(root.BRYMEVoiceover)root.BRYMEVoiceover.stopAll();var r=rootEl();r.textContent='';try{root.scrollTo(0,0);}catch(e){}return r;}
function btn(text,fn,attr){var b=el('button','au-btn',text);b.type='button';if(attr)b.setAttribute(attr,'1');b.addEventListener('click',function(){fn();});return b;}
function title(r,kicker,heading,sub){var map=el('a','au-map-link','← Case map');map.href='/play/detective/map/';r.appendChild(map);r.appendChild(el('p','au-kicker',kicker));r.appendChild(el('h1','au-title',heading));if(sub)r.appendChild(el('p','au-lede',sub));if(!storage)r.appendChild(el('p','au-warning','This browser is not saving progress. Keep this tab open to finish.'));}
var profiles={ada:{rate:0.88,pitch:0.92},emeka:{rate:0.86,pitch:0.72},zainab:{rate:0.92,pitch:1.02},femi:{rate:1.0,pitch:0.78},teni:{rate:0.98,pitch:0.87}};
function say(text,explicit,person){var v=root.BRYMEVoiceover,sound=root.BRYMESound;if(!v||!v.available()){if(explicit)alert('Speech is unavailable on this device. The text remains visible.');return;}if(sound&&sound.prefs&&!sound.prefs().sound){if(explicit)alert('Turn sound on to hear this.');return;}v.speakOnce(text,profiles[person]||{rate:0.9,pitch:0.9});}
function audio(text,person){var b=btn(person?'▶ Hear statement':'▶ Hear background',function(){stopEndingVoice('Full narration stopped. Choose Hear narration again to restart it.');if(introVoice){try{introVoice.stop()}catch(e){}introVoice=null;}say(text,true,person)});b.className='au-audio';return b;}
function answer(id){return state.answers[id];}
function all(person,round){return (person[round]||[]).every(function(q){return !!answer(q[0]);});}
function gotoPhase(x){state.phase=x;save();board();}
function intro(){var r=clear();document.documentElement.removeAttribute('data-ad-hold');title(r,'CASE 002 · A BRYME DETECTIVE STORY','The Lagos Star','Five witnesses. One missing diamond. Every account matters.');var image=el('img','au-cover');image.src='/assets/detective/scenes/aurelia-gallery.webp';image.alt='A gallery at night: an empty diamond display and five people.';r.appendChild(image);r.appendChild(el('p','au-art-credit','Fictional scene · AI-generated illustration'));var copy=el('div','au-panel');copy.appendChild(el('p','au-story',story));copy.appendChild(audio(story));r.appendChild(copy);r.appendChild(btn('Meet the witnesses',function(){state.phase='introductions';state.introIndex=0;save();introductions(0,false)},'data-start'));}
function introductions(index,review){
 index=Math.max(0,Math.min(S.length-1,Number(index)||0));
 if(!review){state.introIndex=index;save();}
 var p=S[index],r=clear(),screen=generation;
 document.documentElement.removeAttribute('data-ad-hold');
 title(r,'MEET THE WITNESSES · '+(index+1)+' OF '+S.length,p.name,p.role+' · Before the interviews');
 var box=el('section','au-panel au-intro-profile');box.setAttribute('data-intro-person',p.id);
 var image=el('img','au-intro-portrait');image.src=p.portrait;image.alt='Portrait of '+p.name;box.appendChild(image);
 box.appendChild(el('h2','','Who they are'));var background=el('p','au-intro-background',p.background);background.setAttribute('data-intro-background',p.id);box.appendChild(background);box.appendChild(audio(p.background));
 box.appendChild(el('h2','','Their opening statement'));var quote=el('blockquote','au-quote au-intro-statement','“'+p.introduction[2]+'”');quote.setAttribute('data-intro-statement',p.id);box.appendChild(quote);box.appendChild(audio(p.introduction[2],p.id));r.appendChild(box);
 var nav=el('div','au-actions');if(index>0)nav.appendChild(btn('Previous person',function(){introductions(index-1,review)},'data-intro-prev'));
 nav.appendChild(btn(index===S.length-1?(review?'Return to the case':'Begin the investigation'):'Next person',function(){if(index<S.length-1){introductions(index+1,review);return;}if(review){board();return;}delete state.introIndex;gotoPhase('first');},'data-intro-next'));
 if(review)nav.appendChild(btn('Back to the case',board,'data-intro-back'));r.appendChild(nav);
 var v=root.BRYMEVoiceover,sound=root.BRYMESound;
 if(v&&v.available()&&(!sound||!sound.prefs||sound.prefs().sound))introVoice=v.speakOnce(p.background,{rate:0.94,pitch:0.9,onDone:function(){if(generation===screen)introVoice=v.speakOnce(p.introduction[2],profiles[p.id]);}});
}
function storyChapter(key){var chapter=STORY_CHAPTERS[key],panel=el('section','au-panel au-story-chapter');panel.setAttribute('data-story-chapter',key);panel.appendChild(el('p','au-kicker','THE STORY CONTINUES'));panel.appendChild(el('h2','',chapter.title));chapter.lines.forEach(function(line){panel.appendChild(el('p','au-story',line));});var hear=audio(chapter.lines.join(' '));hear.textContent='▶ Hear this chapter';panel.appendChild(hear);return panel;}
function phaseAdvance(){if(state.phase==='first'&&S.every(function(x){return all(x,'round1')}))state.phase='lab';if(state.phase==='second'&&['emeka','zainab','femi'].every(function(id){return all(BY[id],'round2')}))state.phase='compare2';save();}
function board(){if(state.phase==='introductions')return introductions(state.introIndex,false);phaseAdvance();if(state.phase==='intro')return intro();if(state.phase==='ending')return ending();var r=clear(),phase=state.phase;document.documentElement.removeAttribute('data-ad-hold');
 title(r,'CASE 002 · THE INVESTIGATION','The gallery file',phase==='first'?'Interview all five people and collect their first statements.':phase==='second'?'Ada and Teni are cleared. Follow up with the three remaining witnesses.':'Your statements are saved. Follow the next step.');
 if(phase==='lab'||phase==='compare1'||phase==='second')r.appendChild(storyChapter('first'));
 if(phase==='compare2'||phase==='final')r.appendChild(storyChapter('second'));
 var step=el('div','au-panel au-step');
 if(phase==='lab'){step.appendChild(el('h2','', 'The word laboratory'));step.appendChild(el('p','','Five synonym and opposite questions. Score at least four to continue.'));step.appendChild(btn('Enter the laboratory',function(){openQuiz(null,'lab')},'data-lab'));}
 if(phase==='compare1'||phase==='compare2'){step.appendChild(el('h2','','Compare the evidence'));step.appendChild(el('p','','Read the collected statements side by side, then choose what they support.'));step.appendChild(btn('Compare statements',function(){compare(phase,0)},'data-compare'));}
 if(phase==='final'){step.appendChild(el('h2','','Two final accounts'));step.appendChild(el('p','','Emeka’s badge appears in the log. Zainab borrowed it. Read the evidence before the truth is revealed.'));step.appendChild(btn('Follow the evidence',finale,'data-final'));}
 if(step.childNodes.length)r.appendChild(step);
 var grid=el('div','au-grid');S.forEach(function(p){var cleared=(phase!=='first'&&phase!=='lab'&&phase!=='compare1'&&['ada','teni'].indexOf(p.id)>=0)||(phase==='final'&&p.id==='femi');var round=phase==='first'?'round1':'round2';var active=phase==='first'||(phase==='second'&&['emeka','zainab','femi'].indexOf(p.id)>=0);var card=el('article','au-card'+(cleared?' is-cleared':''));card.setAttribute('data-person',p.id);var face=el('img','au-portrait');face.src=p.portrait;face.alt='Portrait of '+p.name;face.loading='lazy';card.appendChild(face);card.appendChild(el('h2','au-name',p.name));card.appendChild(el('p','au-role',p.role));card.appendChild(el('p','au-hook',p.hook));card.appendChild(el('p','au-status',cleared?'Cleared from the inquiry':active?(all(p,round)?'Statements collected':'Ready to interview'):'Not active in this round'));if(active&&!all(p,round)){var b=btn('Question '+p.name.split(' ')[0],function(){if(state.unlock[p.id+'-'+round])interview(p,round);else openQuiz(p,round)},'data-question-person');card.appendChild(b);}grid.appendChild(card);});r.appendChild(grid);
 var nav=el('div','au-actions');nav.appendChild(btn('Meet the witnesses again',function(){introductions(0,true)},'data-review-witnesses'));nav.appendChild(btn('Open notebook',notebook,'data-notebook'));var back=el('a','au-link','View the case map');back.href='/play/detective/map/';nav.appendChild(back);r.appendChild(nav);
}
function openQuiz(p,round){
 var isConnect=!!p&&((p.id==='emeka'&&round==='round1')||(p.id==='zainab'&&round==='round2'));
 var r=clear(),id=generation;title(r,isConnect?'WORD CONNECT':round==='lab'?'WORD LABORATORY':'VOCABULARY CLASH',round==='lab'?'Read the words carefully':'Earn '+p.name.split(' ')[0]+'’s attention',isConnect?'Find every required word. There is no timer; hints are available.':round==='lab'?'Five questions. Four correct answers pass.':'Five mixed questions, including a brain teaser and a word guess. Four correct answers open the interview.');
 var slot=el('div','au-quiz');r.appendChild(slot);r.appendChild(btn('Close and return to the file',board,'data-close-quiz'));
 function complete(result){if(id!==generation||!result.passed)return;if(round==='lab'){state.phase='compare1';save();board();return;}state.unlock[p.id+'-'+round]=true;save();interview(p,round);}
 if(isConnect){slot.textContent='Loading word set…';var recent=state.connectRecent||[];
  Promise.all([root.BRYMEData.pickConnectLevel(1,recent),root.BRYMEData.words()]).then(function(x){if(id!==generation)return;var level=x[0];if(!level)throw Error('no level');state.connectRecent=recent.concat(level.id).slice(-12);save();slot.textContent='';return root.BRYMEConnect.mount(slot,{level:level,words:x[1],onExit:board}).then(complete);}).catch(function(){if(id===generation)slot.textContent='The word set could not load. Check your connection, close this panel and try again.';});return;}
 var selected=round==='lab'?bank.filter(function(q){return q.kind==='synonym'||q.kind==='antonym'}):bank.filter(function(q){return q.kind!=='case'}).concat(caseQuestions);
 root.BRYMEClash.mount(slot,{bank:selected,specials:round!=='lab',suspect:p||undefined}).then(complete);
}
function interview(p,round){var r=clear();title(r,round==='round1'?'FIRST INTERVIEW':'FOLLOW-UP INTERVIEW',p.name,p.role+' · '+p.hook);var list=el('div','au-panel');var face=el('img','au-room-portrait');face.src=p.portrait;face.alt='Portrait of '+p.name;list.appendChild(face);(p[round]||[]).forEach(function(q){var wrap=el('div','au-turn');wrap.setAttribute('data-statement',q[0]);if(answer(q[0])){wrap.appendChild(el('h2','au-question',q[1]));wrap.appendChild(el('p','au-answer',q[2]));wrap.appendChild(audio(q[2],p.id));}else{var ask=btn(q[1],function(){state.answers[q[0]]=q[2];save();say(q[2],false,p.id);var a=el('p','au-answer',q[2]);wrap.textContent='';wrap.appendChild(el('h2','au-question',q[1]));wrap.appendChild(a);wrap.appendChild(audio(q[2],p.id));},'data-ask');ask.setAttribute('data-qid',q[0]);wrap.appendChild(ask);}list.appendChild(wrap);});r.appendChild(list);var actions=el('div','au-actions');actions.appendChild(btn('Back to the file',board,'data-back-file'));actions.appendChild(btn('Open notebook',function(){notebook(p,round)},'data-notebook'));r.appendChild(actions);}
function notebook(person,round){var r=clear();title(r,'DETECTIVE’S NOTEBOOK','The statements','Your notes are saved on this device, separately from the Blackwood case.');S.forEach(function(p){var qs=(p.round1||[]).concat(p.round2||[]).filter(function(q){return !!answer(q[0])});if(!qs.length)return;var section=el('section','au-panel');section.appendChild(el('h2','',p.name));qs.forEach(function(q){section.appendChild(el('p','au-note-q',q[1]));section.appendChild(el('p','au-answer',q[2]));section.appendChild(audio(q[2],p.id));});var lab=el('label','au-note-label','Your notes about '+p.name);var field=el('textarea','au-notes');field.value=state.notes[p.id]||'';field.addEventListener('input',function(){state.notes[p.id]=field.value;save()});lab.appendChild(field);section.appendChild(lab);r.appendChild(section);});r.appendChild(btn('Back',function(){if(person)interview(person,round);else board()},'data-notebook-back'));}
function compare(phase,index){var r=clear(),q=comparisons[phase][index];title(r,'EVIDENCE COMPARISON','Read the accounts','Comparison '+(index+1)+' of '+comparisons[phase].length+'. Incorrect choices can be tried again.');var box=el('div','au-panel');q.ids.forEach(function(id){S.forEach(function(p){(p.round1||[]).concat(p.round2||[]).forEach(function(a){if(a[0]===id){box.appendChild(el('h2','au-question',p.name));box.appendChild(el('blockquote','au-quote',answer(id)||''));}})});});box.appendChild(el('h2','au-prompt',q.ask));var feedback=el('p','au-feedback');feedback.setAttribute('role','status');q.opts.forEach(function(option,i){var b=btn(option,function(){if(i!==q.correct){feedback.textContent='Look at the statements again and try another answer.';return;}box.querySelectorAll('[data-choice]').forEach(function(x){x.disabled=true});feedback.textContent='Correct. '+q.why;var next=btn(index+1<comparisons[phase].length?'Next comparison':'Finish comparison',function(){if(index+1<comparisons[phase].length)compare(phase,index+1);else{state.phase=phase==='compare1'?'second':'final';save();board();}},'data-compare-next');box.appendChild(next);});b.className='au-choice';b.setAttribute('data-choice',String(i));box.appendChild(b);});box.appendChild(feedback);r.appendChild(box);r.appendChild(btn('Back to the file',board,'data-back-file'));}
function finale(){var r=clear();title(r,'THE FINAL TWO','The badge and the crate','The badge is not the same thing as the person holding it.');var panel=el('div','au-panel');panel.appendChild(el('p','au-story','Emeka’s badge appears in the maintenance log. But his recorded interview places him in the security room at 8:12, and he says Zainab had borrowed the badge. The uncut recording supports him.'));panel.appendChild(el('p','au-story','Zainab says the crate was sealed with blue wax. Police photographed an intact red seal with her own Z B stamp before scanning the crate. Inside is the Lagos Star. Her signature on the loading record ties her to that crate.'));r.appendChild(panel);r.appendChild(btn('Hear what really happened',function(){state.phase='ending';save();ending()},'data-reveal'));r.appendChild(btn('Read the notebook',notebook));}
function ending(){
 var r=clear();document.documentElement.removeAttribute('data-ad-hold');
 title(r,'CASE CLOSED','The diamond comes home','The evidence identifies Zainab Bello, the restoration specialist.');
 var narration=[],captions=[];
 var controls=el('div','au-end-controls');controls.appendChild(el('p','au-end-control-title','The story, told aloud'));
 var status=el('p','au-end-status','');status.setAttribute('role','status');status.setAttribute('aria-live','polite');controls.appendChild(status);endingStatus=status;
 var controlsRow=el('div','au-actions au-end-actions');
 controlsRow.appendChild(btn('Stop narration',function(){stopEndingVoice('Narration stopped. The complete story remains visible below.');if(root.BRYMEVoiceover)root.BRYMEVoiceover.stopAll();},'data-end-stop'));
 controlsRow.appendChild(btn('Hear narration again',function(){playNarration(true)},'data-end-replay'));controls.appendChild(controlsRow);r.appendChild(controls);
 var panel=el('div','au-panel au-ending-story');panel.setAttribute('data-end-story','1');
 function addLine(line,quote){var p=el('p','au-story au-end-line',quote?'“'+line+'”':line);panel.appendChild(p);narration.push(line);captions.push(p);}
 function scene(heading,lines){panel.appendChild(el('h2','',heading));lines.forEach(function(line){addLine(line,false);});var hear=audio(lines.join(' '));hear.textContent='▶ Hear this part';panel.appendChild(hear);}
 function artwork(src,alt){var figure=el('figure','au-end-art');var image=el('img','au-end-image');image.src=src;image.alt=alt;image.loading='lazy';figure.appendChild(image);figure.appendChild(el('figcaption','au-end-art-credit','Fictional scene · AI-generated illustration'));panel.appendChild(figure);}
 function playNarration(explicit){
  stopEndingVoice();captions.forEach(function(p){p.classList.remove('is-narrating')});var voice=root.BRYMEVoiceover,sound=root.BRYMESound,screen=generation;
  if(!voice||!voice.available()){status.textContent='Speech is unavailable on this device. The complete story is visible below.';return;}
  if(sound&&sound.prefs&&!sound.prefs().sound){status.textContent='Sound is off. Turn it on, then select Hear narration again. The full story remains visible.';return;}
  status.textContent=explicit?'Narration started. The full story is visible below.':'Narration is starting. If your browser blocks automatic speech, select Hear narration again.';
  try {if(voice.stopAll)voice.stopAll();endingVoice=voice.speak(narration,{rate:0.92,pitch:0.9,onLine:function(i){if(screen!==generation)return;captions.forEach(function(p,n){p.classList.toggle('is-narrating',n===i)});},onDone:function(){if(screen!==generation)return;endingVoice=null;captions.forEach(function(p){p.classList.remove('is-narrating')});status.textContent='Narration finished. You can hear it again or read the story below.';}});}
  catch(e){endingVoice=null;status.textContent='Speech could not start. Select Hear narration again or read the story below.';}
 }

 scene('Why the theft began',[
  'Zainab’s conservation business was in debt, and the pressure of unpaid bills had become overwhelming. She decided to steal the Lagos Star and hoped to sell it. Emeka’s own financial worries had made him look like another possible suspect, but needing money did not make him a thief.',
  'Earlier that evening, Zainab borrowed Emeka’s badge after her own failed. The badge log later recorded its use, not the identity of the person holding it.'
 ]);
 scene('What happened at the gallery',[
  'At 8:12, Zainab used the borrowed badge to put the gallery camera and display alarm into maintenance mode from the workshop. She opened the display and hid the diamond in a transport crate. At 8:22 she signed the crate out and sealed it with red wax bearing her Z B stamp.',
  'The crate had not left the building. Emeka locked it in the loading room. At 8:24, Ada found the display open and the Lagos Star missing, and called security.'
 ]);
 scene('How the detective checked the accounts',[
  'Femi’s uncut recording put him and Emeka together in the security room from 8:10 to 8:18, including the time the system was switched to maintenance. The badge entry alone therefore did not show that Emeka used it.',
  'Zainab claimed she had used blue wax and had not touched red wax. Police photographed an intact red seal with her stamp and scanned the crate before opening it; the scan showed the diamond inside. The seal, the loading record, the recording and her account together led investigators back to her.'
 ]);
 artwork('/assets/detective/scenes/aurelia-confession.webp','Zainab at an interview table in Lagos.');
 panel.appendChild(el('h2','','Zainab’s confession'));addLine(confession,true);panel.appendChild(audio(confession,'zainab'));
 artwork('/assets/detective/scenes/aurelia-recovery.webp','The recovered diamond on display as Ada and Emeka stand nearby.');
 scene('What happened afterwards',[
  'Police recover the diamond from the sealed crate and take Zainab into custody. She is later convicted of the theft. Her financial troubles explain the pressure she felt; they do not excuse her decision to steal or to let suspicion fall on Emeka.',
  'Ada apologises to Emeka for the suspicion caused by his badge. The gallery restores the Lagos Star to a protected display and introduces separate identity checks. Emeka returns to work, still facing his family’s bills but no longer accused of taking the diamond.',
  'At the end of a long night, Ada thanks the detective. The stone is home because the investigation looked beyond who needed money and checked what the evidence could actually prove.'
 ]);
 r.appendChild(panel);if(root.BRYMEStoryFilm)r.appendChild(btn('▶ Watch the full story',function(){var slides=[{speaker:'Narrator',text:story,image:'/assets/detective/scenes/aurelia-gallery.webp'}];function round(name){S.forEach(function(p){(p[name]||[]).forEach(function(q){slides.push({speaker:'Detective',text:q[1],image:'/assets/detective/portraits/blackwood-detective-interview.webp'});slides.push({speaker:p.name,text:q[2],image:p.portrait});});});}round('round1');STORY_CHAPTERS.first.lines.forEach(function(x){slides.push({speaker:'Narrator',text:x,image:'/assets/detective/scenes/aurelia-gallery.webp'})});round('round2');STORY_CHAPTERS.second.lines.forEach(function(x){slides.push({speaker:'Narrator',text:x,image:'/assets/detective/scenes/aurelia-gallery.webp'})});narration.forEach(function(x){slides.push({speaker:x===confession?'Zainab Bello':'Narrator',text:x,image:x===confession?BY.zainab.portrait:'/assets/detective/scenes/aurelia-recovery.webp'})});var r=clear();root.BRYMEStoryFilm.play(r,slides,ending)},'data-watch-story'));var archive=el('details','au-panel au-story-archive');archive.setAttribute('data-story-archive','1');archive.appendChild(el('summary','','Read the earlier story chapters'));archive.appendChild(storyChapter('first'));archive.appendChild(storyChapter('second'));r.appendChild(archive);r.appendChild(btn('Read the notebook',notebook,'data-notebook'));r.appendChild(btn('Meet the witnesses again',function(){introductions(0,true)},'data-review-witnesses'));r.appendChild(btn('Play this case again',function(){if(confirm('Start Case 002 again? Its saved statements and notes will be reset. Your Blackwood case will not be changed.')){if(root.BRYMEProgress&&!root.BRYMEProgress.restartSecond()){alert('This browser could not preserve your completed case. Replay was cancelled.');return;}state=initial();save();intro()}},'data-replay'));var nextCase=el('a','au-link','Continue to Case 003: The Broadcast Switch');nextCase.href='/play/detective/case-003/';r.appendChild(nextCase);var back=el('a','au-link','View the case map');back.href='/play/detective/map/';r.appendChild(back);
 playNarration(false);
}
function boot(){if(!root.BRYMEProgress||!root.BRYMEProgress.canEnterSecond()){var locked=clear();document.documentElement.removeAttribute('data-ad-hold');title(locked,'CASE 002 · LOCKED','The next case awaits','Complete The Blackwood Case to unlock The Lagos Star.');var map=el('a','au-link','View the case map');map.href='/play/detective/map/';locked.appendChild(map);return;}load();fetch('/assets/detective/data/general-vocab.json?v=3f4d3ac4ddf7').then(function(r){if(!r.ok)throw Error('bank');return r.json()}).then(function(x){bank=x;if(!root.BRYMEClash)throw Error('mechanic');board()}).catch(function(){var r=clear();title(r,'CASE 002','The case could not load','Check your connection and reload. Your saved progress has not been cleared.');});}
root.BRYMEAurelia={people:S,caseQuestions:caseQuestions,comparisons:comparisons};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})(window);
