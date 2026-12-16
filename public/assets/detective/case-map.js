(function(root){'use strict';var P=root.BRYMEProgress;
function el(t,c,x){var n=document.createElement(t);if(c)n.className=c;if(x!==undefined)n.textContent=x;return n;}
function link(text,url,cls){var a=el('a',cls||'cm-action',text);a.href=url;return a;}
function replay(text,key,url){var b=el('button','cm-secondary',text);b.type='button';b.addEventListener('click',function(){
 var label=key===1?'Blackwood':key===2?'The Lagos Star':'The Broadcast Switch';
 if(!root.confirm('Start '+label+' again? Its statements and notes will be reset. Your other case and unlocked levels will stay safe.'))return;
 var ok=key===1?P.restartFirst():key===2?P.restartSecond():P.restartThird();if(!ok){root.alert('This browser could not save that change. Your case was not reset.');return;}root.location.href=url;
 });return b;}
function boot(){var m=document.getElementById('case-map');if(!m||!P)return;m.textContent='';
 var d1=P.firstComplete(),unlocked=P.canEnterSecond(),d2=P.secondComplete(),unlocked3=P.canEnterThird(),d3=P.thirdComplete(),s1=P.first(),s2=P.second(),s3=P.third();
 m.appendChild(el('p','cm-kicker','BRYME DETECTIVE GAMES · YOUR JOURNEY'));m.appendChild(el('h1','cm-title','The case map'));
 m.appendChild(el('p','cm-lede','Every case is a story. Return to earlier investigations whenever you like; London is available as a separate chapter preview.'));
 var list=el('ol','cm-list');
 function card(n,title,desc,img,status,actions,locked){var li=el('li','cm-card'+(locked?' is-locked':''));li.setAttribute('data-case',String(n));
  var media=el('div','cm-media');if(img){var i=el('img','cm-image');i.src=img;i.alt='';i.loading=n===1?'eager':'lazy';media.appendChild(i);}else media.appendChild(el('div','cm-placeholder','?'));
  media.appendChild(el('span','cm-number',String(n).padStart(2,'0')));li.appendChild(media);
  var copy=el('div','cm-copy');copy.appendChild(el('p','cm-status',status));copy.appendChild(el('h2','cm-name',title));copy.appendChild(el('p','cm-desc',desc));
  var row=el('div','cm-actions');actions.forEach(function(a){row.appendChild(a)});copy.appendChild(row);li.appendChild(copy);list.appendChild(li);}
 var saga=null;try{saga=JSON.parse(localStorage.getItem('bryme-blackwood-saga-v1')||'null')}catch(e){}
 var a1=[];a1.push(link(saga?'Continue Blackwood':'Start Blackwood','/play/detective/'));
 if(d1&&saga)a1.push(link('Replay a completed level','/play/detective/'));
 card(1,'The Blackwood Case','A conviction, five accounts and a story someone wants buried.','/assets/detective/scenes/blackwood-house.webp',d1?'✓ Completed':saga?'In progress':'Start here',a1,false);
 var a2=[];if(unlocked){a2.push(link(d2&&s2&&s2.phase==='ending'?'View the ending':s2&&s2.phase!=='intro'?'Continue case':'Start Case 002','/play/detective/case-002/'));if(d2)a2.push(replay('Play Case 002 again',2,'/play/detective/case-002/'));}
 card(2,'The Lagos Star','A diamond vanishes from a Lagos gallery. Five witnesses remain.','/assets/detective/scenes/aurelia-gallery.webp',unlocked?(d2?'✓ Completed':s2&&s2.phase!=='intro'?'In progress':'Unlocked'):'🔒 Finish Case 001 to unlock',a2,!unlocked);
 var a3=[];if(unlocked3){a3.push(link(d3&&s3&&s3.phase==='ending'?'View the ending':s3&&s3.phase!=='intro'?'Continue case':'Start Case 003','/play/detective/case-003/'));if(d3)a3.push(replay('Play Case 003 again',3,'/play/detective/case-003/'));}
 card(3,'The Broadcast Switch','A literary prize announcement goes wrong on air. Who changed the recording?','/assets/detective/scenes/broadcast-studio.webp',unlocked3?(d3?'✓ Completed':s3&&s3.phase!=='intro'?'In progress':'Unlocked'):'🔒 Finish Case 002 to unlock',a3,!unlocked3);
 var london=null;try{london=JSON.parse(localStorage.getItem('bryme-london-saga-v1')||'null')}catch(e){}
 card(4,'The Woman Who Called After She Died','A missing child, a locked apartment and a call from a dead woman’s number. Chapters 1 and 2 are playable; the rest is in development.','/assets/detective/scenes/london-call.webp',london?'London · In progress':'Chapters 1–2 · Preview',[link(london?'Continue London':'Play London','/play/detective/london/')],false);
 card(5,'A new investigation','A new story is being planned.',null,'Coming soon',[],true);
 m.appendChild(list);m.appendChild(el('p','cm-foot','Progress is saved on this browser and device when storage is available. New case illustrations are AI-generated.'));
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})(window);
