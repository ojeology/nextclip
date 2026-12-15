/* The final two: a guided reveal, never a wrong-culprit guessing screen. */
(function (root) {
  'use strict';
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function show(opt, shell) {
    var State = root.BRYMEDetectiveState;
    if (!State.canEnter('accuse')) { shell.toast('Complete the three follow-up interviews first.'); shell.show('suspects'); return; }
    var CASE = shell.caseData(), s = State.state();
    var mount = document.getElementById('dt-root');
    mount.textContent = '';
    var wrap = el('div', 'dt-shell dt-final');
    wrap.appendChild(el('p', 'dt-kicker', 'The final two'));
    wrap.appendChild(el('h1', 'dt-screen-title', 'Their last accounts'));
    wrap.appendChild(el('p', 'dt-screen-lede', 'Two people remain. Read the words they gave you. The evidence will reveal what happened.'));
    (CASE.storyFlow.finalTwo || []).forEach(function (id) {
      var sus = shell.suspectById(id);
      if (!sus) return;
      var section = el('section', 'dt-final-person');
      section.setAttribute('data-final-person', id);
      var name = el('div', 'dt-final-person-head');
      if (sus.portrait) { var im = el('img', 'dt-final-face'); im.src = sus.portrait; im.alt = ''; name.appendChild(im); }
      var title = el('div'); title.appendChild(el('h2', 'dt-final-name', sus.name));
      title.appendChild(el('p', 'dt-stmt-meta', sus.role)); name.appendChild(title); section.appendChild(name);
      State.statementsFor(id, 2).forEach(function (statement) {
        var block = el('blockquote', 'dt-final-quote');
        block.appendChild(el('p', 'dt-stmt-q', statement.question));
        block.appendChild(el('p', 'dt-stmt-a', '“' + statement.answer + '”'));
        section.appendChild(block);
      });
      wrap.appendChild(section);
    });
    var reveal = el('button', 'dt-btn dt-btn--wide', 'Follow the evidence');
    reveal.type = 'button'; reveal.setAttribute('data-final-reveal', '1');
    reveal.addEventListener('click', function () {
      reveal.disabled = true;
      var sol = CASE.solution || {}, culprit = shell.suspectById(sol.culprit) || {};
      var result = el('section', 'dt-hook is-find dt-final-result');
      result.setAttribute('data-final-result', '1');
      result.appendChild(el('p', 'dt-hook-label', 'The truth comes out'));
      result.appendChild(el('h2', 'dt-screen-title', (culprit.name || 'The culprit') + ' is apprehended.'));
      result.appendChild(el('p', 'dt-answer-text', 'The conflicting accounts about the tray and the pantry give the detective a reason to investigate David further; they are not proof of poisoning on their own.'));
      result.appendChild(el('p', 'dt-answer-text', 'Police return to Marcus, the visitor who survived. His account of a confrontation over Otto’s accounts leads them back to David. Confronted with the renewed inquiry, David admits the poisoning. Police take him into custody and reopen the case against Otto.'));
      var next = el('button', 'dt-btn dt-btn--small', 'See what happened to Otto');
      next.type = 'button'; next.setAttribute('data-final-ending', '1');
      next.addEventListener('click', function () {
        s.accusation = {suspectId: sol.culprit, correct: true, at: Date.now(), attempts: 1, tried: [sol.culprit]};
        s.stage = 'complete'; State.save(); shell.show('ending');
      });
      result.appendChild(next); wrap.appendChild(result);
      try { result.scrollIntoView({behavior:'smooth', block:'nearest'}); } catch (e) {}
    });
    wrap.appendChild(reveal);
    var back = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Back to the case file');
    back.type='button'; back.addEventListener('click', function () { shell.show('suspects'); });
    wrap.appendChild(back); mount.appendChild(wrap);
  }
  var api = {show:show};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEAccuse = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
