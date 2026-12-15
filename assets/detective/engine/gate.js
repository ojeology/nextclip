/* The gate controller — the ONLY module that talks to a mechanic.
 *
 * THE SEAM THE REBUILD IS BUILT AROUND.
 *
 * Before: a gate was a NAVIGATION. play-investigation.js set
 * `go.href = '/play/vocabulary-clash/?gate=wife:1'`, the player left the
 * investigation, played a page, and came back to have the verdict read out of
 * localStorage. The brief forbids exactly that ("No redirect, no 'go play
 * something and come back'").
 *
 * Now: mountGate() draws the mechanic inside the current scene and resolves to
 * a verdict. Nothing navigates. The mechanic is handed words and returns
 * {passed, score, details}; it never learns who the suspect is.
 *
 * Adding a case needs no change here. Adding a MECHANIC needs one line in the
 * registry below, and only if it obeys the same mount contract.
 */
(function (root) {
  'use strict';

  /* ============================================ THE CASE AS THE QUESTION BANK
   *
   * Every suspect statement in case-001 carries `labClues`: the words that
   * matter in what they said, each with the meaning it carries THERE.
   *
   * "Another word for left" is a weak clue on its own; quoted underneath Mrs.
   * Blackwood's actual sentence - "I saw my husband leave the house at about
   * 7:15 PM" - it becomes a question about the case: does the player understand
   * what she is claiming, and how certain she is of it.
   *
   * Distractors are words from the SAME suspect's other statements, so the
   * choice is between things this person actually said. Picking the wrong one is
   * a plausible misreading of the testimony rather than a guess at a word list.
   *
   * Nothing here is invented: if a case carries no clues this returns [] and the
   * general bank is used instead. */
  function buildCaseBank(suspect, round) {
    if (!suspect || !suspect.interviews) return [];
    var rounds = round === 2 ? ['second', 'first'] : ['first', 'second'];
    var pool = [];
    rounds.forEach(function (rk) {
      ((suspect.interviews && suspect.interviews[rk]) || []).forEach(function (q) {
        (q.labClues || []).forEach(function (lc) {
          if (!lc || !lc.word) return;
          pool.push({
            word: String(lc.word),
            clue: String(lc.clue || ''),
            fromLine: trimSentence(q.a, lc.word),
            fromWho: suspect.name || '',
            statementId: q.id
          });
        });
      });
    });
    if (pool.length < 4) return [];

    var vocabulary = [];
    rounds.forEach(function (rk) {
      ((suspect.interviews && suspect.interviews[rk]) || []).forEach(function (q) {
        (q.words || []).forEach(function (w) {
          if (w && vocabulary.indexOf(String(w)) === -1) vocabulary.push(String(w));
        });
      });
    });

    return pool.map(function (item, i) {
      var wrong = [];
      var candidates = vocabulary.concat(pool.map(function (x) { return x.word; }));
      /* A DISTRACTOR MAY NOT BE PRINTED IN THE QUOTATION ABOVE THE OPTIONS.
       *
       * Once the answer is masked out of the statement, any other word from
       * that same statement can be dropped straight back into the gap and read
       * perfectly: "I thought it ____ then. Now I find it disturbing." offers
       * "Disturbing" as a wrong option, but it is sitting in the evidence, so
       * it looks like the missing word. The gap must accept exactly one word,
       * and it must be the one the witness chose - so the distractor pool
       * excludes anything the quoted sentence already says. */
      var lineText = String(item.fromLine || '').toLowerCase();
      /* ...and it may not be printed in the QUESTION either. A distractor that
       * appears verbatim in the sentence above the options is not a wrong
       * answer, it is a second copy of the question's own words - the player
       * reported that as "the answers are in the question", so the rule is
       * enforced here at generation time and not merely wherever the data
       * happens to be tidy. */
      var askText = String(item.clue || '').toLowerCase();
      for (var k = 0; k < candidates.length && wrong.length < 3; k++) {
        var cand = candidates[(k + i * 3) % candidates.length];
        var low = String(cand).toLowerCase();
        if (low === item.word.toLowerCase()) continue;
        if (wrong.some(function (w) { return w.toLowerCase() === low; })) continue;
        var wordRe = new RegExp('\\b' + low.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b');
        if (wordRe.test(lineText) || askText.indexOf(low) !== -1) continue;
        wrong.push(capitalise(cand));
      }
      /* If that filter leaves the fixture short of three, borrow from the whole
       * suspect's vocabulary rather than ship a two-option question. */
      for (var j = 0; j < vocabulary.length && wrong.length < 3; j++) {
        var alt = String(vocabulary[j]).toLowerCase();
        if (alt === item.word.toLowerCase()) continue;
        if (wrong.some(function (w) { return w.toLowerCase() === alt; })) continue;
        if (new RegExp('\\b' + alt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(lineText)) continue;
        if (askText.indexOf(alt) !== -1) continue;
        wrong.push(capitalise(vocabulary[j]));
      }
      /* THE ANSWER MUST NOT BE IN THE QUESTION.
       *
       * The first version asked "What does 'assumption' mean here? Something
       * taken for granted, never checked." - which printed the definition next
       * to the word and then offered the word as one of four options. Every
       * answer could be reached without reading a single statement, and the
       * gate became a matching exercise: find the word that also appears in the
       * sentence above it.
       *
       * So the definition is GONE from the prompt. What is shown is the
       * MEANING - the paraphrase a careful reader would supply - and the
       * question asks which word the witness used to say it. That inverts the
       * exercise correctly: you read what they meant, then you name the word
       * they chose. The clue survives as the ANSWER EXPLANATION (`why`), which
       * is where a definition is useful and where it cannot give anything away
       * before the player commits.
       *
       * The word itself is not named in the prompt at all, and the quoted
       * statement has the target word blanked out, because a passage containing
       * the answer is the same giveaway in a longer form. */
      return {
        id: 'clue-' + (item.statementId || i) + '-' + item.word,
        statementId: item.statementId,
        kind: 'case',
        word: item.word,
        /* The ASK first, because it is the only line that is always the same
         * and the player needs to learn it in one glance; then the clue as the
         * evidence they are being asked to name. No prefix like "They meant"
         * is prepended: the clues are written in half a dozen shapes ("Another
         * word for left.", "What a man like him calls his job.", "Exactly, to
         * the minute.") and every single prefix reads as broken grammar on
         * some of them. The clue is quoted verbatim and left to speak. */
        prompt: 'Which word did they use?\n\n' + capitalise(stripFullStop(item.clue)) + '.',
        options: [capitalise(item.word)].concat(wrong),
        correct: 0,           /* the mechanic shuffles and carries it */
        why: '\u201c' + capitalise(item.word) + '\u201d \u2014 ' +
             lowerFirst(stripFullStop(item.clue)) + '.',
        fromLine: maskWord(item.fromLine, item.word),
        fromWho: item.fromWho
      };
    });
  }

  /* "Another word for left." -> "another word for left" */
  function lowerFirst(s) {
    var v = String(s || '').trim();
    if (!v) return v;
    /* Keep proper nouns and acronyms alone; only soften an ordinary capital. */
    if (v.length > 1 && v[1] === v[1].toUpperCase() && v[1] !== v[1].toLowerCase()) return v;
    return v.charAt(0).toLowerCase() + v.slice(1);
  }
  function stripFullStop(s) {
    return String(s || '').trim().replace(/[.!]+$/, '');
  }

  /* BLANK THE ANSWER OUT OF THE QUOTATION.
   *
   * The statement is what makes the gate feel like the case instead of a quiz -
   * but quoting the sentence WITH the target word in it hands over the answer,
   * just in a longer sentence. The word is replaced by a gap of the same shape,
   * so the player reads the testimony and still has to supply the word. */
  function maskWord(line, word) {
    if (!line || !word) return line || '';
    var re = new RegExp('\\b' + String(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'gi');
    return String(line).replace(re, '\u2581\u2581\u2581');
  }

  /* The clause that contains the word, so a quotation on screen stays short
   * enough to read at a glance. */
  function trimSentence(sentence, word) {
    if (!sentence) return '';
    var s = String(sentence).trim();
    if (s.length <= 150) return s;
    var at = s.toLowerCase().indexOf(String(word).toLowerCase());
    if (at < 0) return s.slice(0, 147) + '\u2026';
    var start = Math.max(0, at - 70);
    var end = Math.min(s.length, at + 90);
    return (start > 0 ? '\u2026' : '') + s.slice(start, end).trim() +
           (end < s.length ? '\u2026' : '');
  }

  function capitalise(w) {
    var s = String(w);
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  var MECHANICS = {
    vocab: {
      /* NOT A WORD TEST: THE READING BEFORE THE INTERVIEW.
       *
       * The label used to be "Vocabulary Clash", which named a mini-game the
       * player had no reason to care about and made the interrogation feel like
       * an interruption between rounds of a quiz app. What is happening is that
       * a witness will not talk to a detective who has not read their account
       * carefully - so the screen is framed as that reading, and the words asked
       * are the ones the suspect actually said. */
      label: 'Vocabulary Clash',
      blurb: 'Word meanings, synonyms, opposites, brain teasers and case clues.',
      mount: function (container, opts) {
        var C = root.BRYMEClash;
        if (!C) return Promise.reject(new Error('Vocabulary Clash did not load'));
        var state = root.BRYMEDetectiveState && root.BRYMEDetectiveState.state();
        var held = state && state.statements || {};
        // Never reveal words from an interview the player has not heard yet.
        var clues = buildCaseBank(opts.suspect, opts.round).filter(function (q) {
          return !!held[q.statementId];
        });
        return fetch('/assets/detective/data/general-vocab.json?v=3f4d3ac4ddf7', { credentials: 'same-origin' })
          .then(function (r) { if (!r.ok) throw new Error('question bank unavailable'); return r.json(); })
          .then(function (general) {
            return C.mount(container, {
              bank: clues.concat(general), suspect: opts.suspect,
              attempt: opts.attempt || 1, recentIds: opts.recentIds || [], onExit: opts.onExit
            });
          }).catch(function () {
            container.textContent = 'The question bank could not be loaded. Check your connection and close this panel to try again.';
            return { passed: false, score: 0, details: { reason: 'no-bank' } };
          });
      }
    },
    connect: {
      label: 'Word Connect',
      blurb: 'Find every word hiding in the letters.',
      /* The set and the dictionary are fetched, so this waits for the data
       * before mounting. The player sees a one-line loading state rather than a
       * blank panel, and a failed fetch says so instead of hanging. */
      mount: function (container, opts) {
        var W = root.BRYMEConnect;
        var D = root.BRYMEData;
        if (!W || !D) return Promise.reject(new Error('Word Connect did not load'));
        return D.pickConnectLevel(opts.round, opts.recentIds || []).then(function (level) {
          if (!level) {
            container.appendChild(root.document.createTextNode('No word set is available.'));
            return { passed: false, score: 0, details: { reason: 'no-level' } };
          }
          if (typeof opts.onLevel === 'function') opts.onLevel(level);
          return W.mount(container, {
            level: level,
            words: (root.BRYME_WORDS || []),
            onExit: opts.onExit
          });
        }).catch(function (err) {
          container.textContent = 'The word set could not be loaded. ' +
            'Check your connection and try again.';
          return { passed: false, score: 0, details: { reason: 'fetch-failed', error: String(err) } };
        });
      }
    }
  };

  /* mountGate({type, suspectId, round, container, onExit})
   *
   * Returns Promise<{passed, score, details}>. The caller (the shell) grants
   * the unlock; the gate deliberately does NOT write to the store, so a gate
   * can never open an interview by itself. */
  function mountGate(cfg) {
    cfg = cfg || {};
    var mech = MECHANICS[cfg.type];
    if (!mech) {
      return Promise.resolve({ passed: false, score: 0, details: { reason: 'unknown-gate-type', type: cfg.type } });
    }
    var container = cfg.container;
    if (!container) {
      return Promise.resolve({ passed: false, score: 0, details: { reason: 'no-container' } });
    }

    /* The heading names the mechanic so the player knows what they are being
     * asked to do, and never mentions another game or a route to visit. */
    var head = root.document.createElement('div');
    head.className = 'dt-gate-head';
    var title = root.document.createElement('p');
    title.className = 'dt-gate-title';
    title.textContent = mech.label;
    head.appendChild(title);
    var blurb = root.document.createElement('p');
    blurb.className = 'dt-gate-blurb';
    blurb.textContent = mech.blurb;
    head.appendChild(blurb);
    container.appendChild(head);

    var body = root.document.createElement('div');
    body.className = 'dt-gate-inner';
    container.appendChild(body);

    return mech.mount(body, {
      round: cfg.round || 1,
      attempt: cfg.attempt || 1,
      bank: cfg.bank || (root.BRYME_CLASH_BANK || []),
      recentIds: cfg.recentIds || [],
      suspectId: cfg.suspectId,
      /* The suspect object itself, so the vocabulary gate can quote the
       * statement a word came from. The MECHANIC still never learns who the
       * culprit is - only what this one person said. */
      suspect: cfg.suspect || null,
      onExit: cfg.onExit, onLevel: cfg.onLevel
    });
  }

  var api = { mount: mountGate, MECHANICS: MECHANICS, buildCaseBank: buildCaseBank };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEGate = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
