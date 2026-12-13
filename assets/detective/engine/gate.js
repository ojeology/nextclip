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

  var MECHANICS = {
    vocab: {
      label: 'Vocabulary Clash',
      blurb: 'Ten questions. Answer eight to earn the interview.',
      /* Which bank to draw from. Set by the shell at boot so the gate does not
       * need to know how the page stages its data. */
      mount: function (container, opts) {
        var C = root.BRYMEClash;
        var D = root.BRYMEData;
        if (!C) return Promise.reject(new Error('Vocabulary Clash did not load'));
        var ready = (opts.bank && opts.bank.length)
          ? Promise.resolve(opts.bank)
          : (D ? D.bank() : Promise.resolve([]));
        return ready.then(function (bank) {
          if (!bank || !bank.length) {
            container.textContent = 'The question bank could not be loaded. ' +
              'Check your connection and try again.';
            return { passed: false, score: 0, details: { reason: 'no-bank' } };
          }
          return C.mount(container, {
            bank: bank,
            attempt: opts.attempt || 1,
            recentIds: opts.recentIds || [],
            onExit: opts.onExit
          });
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
      onExit: cfg.onExit
    });
  }

  var api = { mount: mountGate, MECHANICS: MECHANICS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEGate = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
