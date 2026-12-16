/* Non-destructive, illustrated story playback. The same case text used by the
   game is read here; no saved state is modified. This is not a video file. */
(function(root){'use strict';
function el(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n}
function play(host,slides,onExit){
 if(!host||!slides||!slides.length)return;var at=0,playing=false,voice=null,timer=null,token=0;
 host.textContent='';var mount=el('div','story-film');mount.setAttribute('data-story-film','');host.appendChild(mount);
 var head=el('div','sf-head');head.appendChild(el('p','sf-kicker','CASE REPLAY · ILLUSTRATED STORY'));head.appendChild(el('h1','','Watch the story unfold'));head.appendChild(el('p','','An illustrated, narrated replay—not a video file. Your saved case will not be changed.'));mount.appendChild(head);
 var art=el('img','sf-image');art.alt='';mount.appendChild(art);var cap=el('div','sf-caption'),count=el('p','sf-count'),speaker=el('p','sf-speaker'),text=el('p','sf-text');cap.appendChild(count);cap.appendChild(speaker);cap.appendChild(text);mount.appendChild(cap);
 var controls=el('div','sf-controls');function b(label,fn,attr){var x=el('button','',label);x.type='button';x.setAttribute(attr,'');x.addEventListener('click',fn);controls.appendChild(x);return x}
 var prev=b('← Previous',function(){go(at-1)},'data-film-prev'),toggle=b('▶ Play',function(){if(playing)pause();else start()},'data-film-toggle'),next=b('Next →',function(){go(at+1)},'data-film-next');b('Exit replay',function(){pause();onExit()},'data-film-exit');mount.appendChild(controls);
 var status=el('p','sf-status');status.setAttribute('role','status');mount.appendChild(status);var details=el('details','sf-transcript');details.appendChild(el('summary','','Read the complete replay'));slides.forEach(function(s){details.appendChild(el('p','',(s.speaker||'Narrator')+': '+s.text))});mount.appendChild(details);
 function cancel(){token++;if(timer){clearTimeout(timer);timer=null}if(voice){try{voice.stop()}catch(e){}voice=null}if(root.BRYMEVoiceover)root.BRYMEVoiceover.stopAll()}
 function paint(){var s=slides[at];art.src=s.image;art.alt=s.alt||'Illustration for '+(s.speaker||'the story');count.textContent='SCENE '+(at+1)+' / '+slides.length;speaker.textContent=s.speaker||'Narrator';text.textContent=s.text;prev.disabled=at===0;next.disabled=at===slides.length-1;toggle.textContent=playing?'Ⅱ Pause':'▶ Play';}
 function finish(){if(!playing)return;if(at>=slides.length-1){playing=false;cancel();paint();status.textContent='Replay finished. You can go back, read the transcript or exit.';return}at++;paint();speak()}
 function speak(){cancel();if(!playing)return;var s=slides[at],id=token,v=root.BRYMEVoiceover, sound=root.BRYMESound;var seconds=Math.max(5,Math.min(30,Math.ceil(s.text.length/13)));
  function fallback(message){if(id!==token||!playing)return;if(timer)clearTimeout(timer);status.textContent=message+' The text is visible; use Pause or Next whenever you wish.';timer=setTimeout(function(){if(id===token)finish()},seconds*1000)}
  if(!v||!v.available()||(sound&&sound.prefs&&!sound.prefs().sound)){fallback('Narration is unavailable or sound is off; the slides advance silently.');return}
  var started=false;status.textContent='Starting narration. If your browser blocks it, the slides will continue silently.';
  try{voice=v.speakCinematic(s.text,{rate:.92,pitch:s.speaker==='Detective'?.82:.94,onStart:function(){if(id!==token)return;started=true;if(timer)clearTimeout(timer);status.textContent='Narration playing. Pause or navigate at any time.';timer=setTimeout(function(){if(id===token)fallback('Narration took too long to finish.')},Math.max(20000,seconds*2500))},onDone:function(){if(id!==token)return;if(timer)clearTimeout(timer);timer=setTimeout(function(){if(id===token)finish()},600)},onError:function(){fallback('Narration could not start.')}});timer=setTimeout(function(){if(id===token&&!started)fallback('The browser did not start narration.')},3000)}catch(e){fallback('Narration could not start.')}
 }
 function pause(){playing=false;cancel();paint();status.textContent='Paused. The full text stays visible.'}
 function start(){if(at===slides.length-1)at=0;playing=true;paint();speak()}
 function go(i){cancel();at=Math.max(0,Math.min(slides.length-1,i));paint();if(playing)speak();else status.textContent='Paused. Select Play to continue.'}
 paint();status.textContent='Select Play to begin. You can also use Previous and Next.';
}
root.BRYMEStoryFilm={play:play};
})(window);
