/* Compare the testimony the detective has actually collected. */
(function (root) {
  'use strict';
  function el(tag, cls, text) { var n=document.createElement(tag); if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n; }
  function show(opt, shell) {
    var S=root.BRYMEDetectiveState, s=S.state(), CASE=shell.caseData(), phase=S.storyPhase();
    if (!S.canEnter('compare')) { shell.show('suspects'); return; }
    var round=phase===1.5?'1':'2', games=(CASE.storyFlow.evidenceGames||{})[round]||[];
    var mount=document.getElementById('dt-root'); mount.textContent='';
    var wrap=el('div','dt-shell dt-compare-game');
    var head=el('div','dt-screen-head');head.appendChild(el('p','dt-kicker','Evidence comparison · round '+round));
    head.appendChild(el('h1','dt-screen-title','What do the statements tell you?'));
    head.appendChild(el('p','dt-screen-lede','Read both statements, then choose the conclusion the evidence supports. If you miss one, try again.'));
    wrap.appendChild(head);
    if(round==='2' && root.BRYMEStory) wrap.appendChild(root.BRYMEStory.blackwood('second'));
    var stage=el('div','dt-compare-stage');wrap.appendChild(stage);mount.appendChild(wrap);
    var i=0;
    function paint() {
      stage.textContent='';
      if(i>=games.length){
        s.evidenceChecks=s.evidenceChecks||{};s.evidenceChecks[round==='1'?'first':'second']=true;s.stage='suspects';S.save();
        var win=el('div','dt-hook is-good');win.appendChild(el('p','dt-hook-label','Evidence compared'));
        win.appendChild(el('p','dt-answer-text',round==='1'?CASE.storyFlow.afterLabReason:CASE.storyFlow.finalTwoReason));
        var go=el('button','dt-btn dt-btn--small',round==='1'?'See the three remaining suspects':'See the final two suspects');
        go.type='button';go.setAttribute('data-evidence-finish','1');go.addEventListener('click',function(){shell.show('suspects');});win.appendChild(go);stage.appendChild(win);return;
      }
      var q=games[i], card=el('section','dt-evidence-question');card.setAttribute('data-evidence-question',String(i+1));
      card.appendChild(el('p','dt-hook-label','Comparison '+(i+1)+' of '+games.length));
      q.statements.forEach(function(id){
        var st=s.statements[id]; if(!st)return;
        var who=shell.suspectById(st.witness)||{};var block=el('blockquote','dt-evidence-quote');
        block.appendChild(el('b','dt-evidence-who',who.name||st.witness));block.appendChild(el('p','dt-stmt-a','“'+st.answer+'”'));card.appendChild(block);
      });
      card.appendChild(el('h2','dt-evidence-prompt',q.question));
      var choices=el('div','dt-evidence-options'), feedback=el('p','dt-evidence-feedback');
      feedback.setAttribute('role','status');
      q.options.forEach(function(text,j){var b=el('button','dt-evidence-option',text);b.type='button';b.setAttribute('data-evidence-option',String(j));
        b.addEventListener('click',function(){
          if(j!==q.correct){feedback.textContent='Look at the statements again. '+q.explain;return;}
          choices.querySelectorAll('button').forEach(function(x){x.disabled=true;});
          feedback.textContent='Correct. '+q.explain;
          var next=el('button','dt-btn dt-btn--small',i+1===games.length?'Finish comparison':'Next comparison');next.type='button';next.setAttribute('data-evidence-next','1');next.addEventListener('click',function(){i++;paint();});card.appendChild(next);
        }); choices.appendChild(b);
      });
      card.appendChild(choices);card.appendChild(feedback);stage.appendChild(card);
    }
    if(!games.length){stage.appendChild(el('p','dt-answer-text','The evidence questions could not load. Your case is saved. Return to the board and try again.'));}
    else paint();
    var back=el('button','dt-btn dt-btn--ghost dt-btn--small','Back to the case');back.type='button';back.addEventListener('click',function(){shell.show('suspects');});wrap.appendChild(back);
  }
  var api={show:show};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.BRYMECompare=api;
})(typeof globalThis!=='undefined'?globalThis:this);
