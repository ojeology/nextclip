/* Story chapters are presentation only: progress is derived from the existing
 * case state, never from a new required flag. Old saves can read them safely. */
(function(root){'use strict';
 var chapters={
  first:{heading:'Chapter 1 · A visit behind bars',lines:[
   'By the time the last household interview ends, the detective has five accounts and no simple answer. Otto’s wife remembers seeing him leave. Sarah remembers serving a meal; the others recall pieces of an evening that has troubled the house for six years.',
   'At the prison, Otto listens as the detective reads from the notebook. “I know what the court decided,” he says. “But I did not attack that man. Please find out what really happened to him.” His account of when he left still needs checking. His denial, however heartfelt, is not proof.',
   'Back at the desk, the detective circles the times and the words each person chose. Before anyone is cleared, the statements must be read carefully and compared.'
  ]},
  second:{heading:'Chapter 2 · The visitor and the missing glass',lines:[
   'The second interviews are finished. Sarah has described the service, the son has remembered the corridor, and Mr. Adeyemi has given his account of his duties. The notebook is fuller, but the detective cannot treat a confident answer as proof.',
   'A visitor survived the attack that sent Otto to prison. One glass remains unexplained, and the accounts of who was where do not all fit neatly together. Was someone protecting a secret, mistaken about the time, or deliberately misleading the court?',
   'In his cell, Otto is still waiting for news. The detective returns to the desk and places the accounts side by side. The next step is to test the differences, not guess at a name.'
  ]}
 };
 function el(t,c,x){var n=document.createElement(t);if(c)n.className=c;if(x!==undefined)n.textContent=x;return n;}
 function make(id){var chapter=chapters[id];if(!chapter)return null;
  var section=el('section','dt-story-chapter');section.setAttribute('data-story-chapter',id);section.appendChild(el('p','dt-story-chapter-kicker','THE STORY CONTINUES'));section.appendChild(el('h2','dt-story-chapter-title',chapter.heading));
  chapter.lines.forEach(function(line){section.appendChild(el('p','dt-story-chapter-text',line));});
  var listen=el('button','dt-story-listen','▶ Hear this chapter');listen.type='button';listen.addEventListener('click',function(){var v=root.BRYMEVoiceover,s=root.BRYMESound;if(!v||!v.available()){root.alert('Speech is unavailable on this device. The story is visible above.');return;}if(s&&s.prefs&&!s.prefs().sound){root.alert('Turn sound on to hear the story.');return;}v.speakOnce(chapter.lines.join(' '),{rate:.94,pitch:.9});});section.appendChild(listen);return section;
 }
 root.BRYMEStory={blackwood:make,chapters:chapters};
})(window);
