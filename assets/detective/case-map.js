(function(root){'use strict';var P=root.BRYMEProgress;
function el(t,c,x){var n=document.createElement(t);if(c)n.className=c;if(x!==undefined)n.textContent=x;return n;}
function link(text,url){var a=el('a','cm-action',text);a.href=url;return a;}
function boot(){var m=document.getElementById('case-map');if(!m||!P)return;m.textContent='';
 m.appendChild(el('p','cm-kicker','BRYME DETECTIVE GAMES · YOUR JOURNEY'));m.appendChild(el('h1','cm-title','The case map'));m.appendChild(el('p','cm-lede','Follow two investigations. Your progress and completed stories stay on this browser and device.'));
 var list=el('ol','cm-list');function card(n,title,desc,img,status,action){var li=el('li','cm-card');li.setAttribute('data-case',String(n));var media=el('div','cm-media'),i=el('img','cm-image');i.src=img;i.alt='';i.loading=n===1?'eager':'lazy';media.appendChild(i);media.appendChild(el('span','cm-number',String(n).padStart(2,'0')));li.appendChild(media);var copy=el('div','cm-copy');copy.appendChild(el('p','cm-status',status));copy.appendChild(el('h2','cm-name',title));copy.appendChild(el('p','cm-desc',desc));var row=el('div','cm-actions');row.appendChild(action);copy.appendChild(row);li.appendChild(copy);list.appendChild(li);}
 var blackwood=null,london=null;try{blackwood=JSON.parse(localStorage.getItem('bryme-blackwood-saga-v1')||'null');london=JSON.parse(localStorage.getItem('bryme-london-saga-v1')||'null')}catch(e){}
 card(1,'The Blackwood Case','A conviction, five accounts and a story someone wants buried.','/assets/detective/scenes/blackwood-house.webp',P.firstComplete()?'✓ Completed':blackwood?'In progress':'Start here',link(blackwood?'Continue Blackwood':'Start Blackwood','/play/detective/'));
 card(2,'The Woman Who Called After She Died','A missing child, a locked apartment and a call from a dead woman’s number. Five connected chapters.','/assets/detective/scenes/london-call.webp',london&&london.completed&&london.completed[5]?'✓ Completed':london?'In progress':'Ready to play',link(london?'Continue London':'Start London','/play/detective/london/'));
 m.appendChild(list);m.appendChild(el('p','cm-foot','Progress is saved on this browser and device when storage is available. New case illustrations are AI-generated.'));
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})(window);
