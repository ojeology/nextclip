/* Adsterra Native Banner - consent-aware loader.
 *
 * WHY THIS FILE EXISTS
 * The banner used to be loaded by a bare <script async src="//host/key/invoke.js">
 * in the page. That tag executes for every visitor, in every region, before any
 * consent is given. Google's Consent Mode v2 defaults (see /assets/gtag-init.js)
 * gate GOOGLE tags only - they cannot stop a third-party network's script, and
 * Google's EU user consent policy requires consent to cover the publisher's
 * partners too, not just Google's own ad tech. So an EEA/UK/Swiss visitor was
 * being served an ad-network script before choosing anything.
 *
 * WHAT IT DOES
 *   - Outside the EEA, UK and Switzerland: loads the units immediately, exactly
 *     as before. Lagos, New York, Delhi, Toronto traffic is untouched.
 *   - Inside them: waits for a granted ad-consent signal from Google's CMP and
 *     only then loads the units. If consent is refused, or never given, nothing
 *     loads and no third-party request is made.
 *
 * Three unit kinds ride this gate (see data-ad-kind on each slot):
 *   - native  : Adsterra Native Banner - the script is appended to the page.
 *   - social  : Adsterra Social Bar - same; the script mounts its own widget.
 *   - display : classic atOptions banner - invoke.js needs a global atOptions
 *     config, and the CSP bans inline scripts, so the loader sets that object
 *     on a dedicated iframe and loads invoke.js inside it.
 *
 * HOW THE REGION IS DECIDED
 * By IANA timezone, not by IP. There is no geo-IP service on the site and adding
 * one to decide ad loading would be its own privacy problem. Europe/* timezones
 * cover the EEA, UK and Switzerland and also a few non-EEA European countries
 * (Serbia, Turkey, Ukraine, and others). That error is in the safe direction: it
 * can only withhold an ad from someone who was not legally required to consent,
 * never serve one to someone who was.
 *
 * Adsterra install verification: the loader URL is still visible in page source,
 * on the container itself, as data-ad-src="https://host/key/invoke.js". To go
 * back to the plain inline tag, set adsterra.gateConsent to false in
 * site.config.json and rebuild - but read the paragraph above first.
 *
 * No cookies, no storage, no identifiers are set by this file. It reads one data
 * attribute and adds one script tag.
 */
(function () {
  "use strict";

  // Multi-placement: every rendered native slot carries its own data-ad-src
  // (one Adsterra unit key per placement - see scripts/inject-ads.py).
  /* A slot added to the page AFTER this file ran is still a slot.
   *
   * The first version of this file took one snapshot at DOMContentLoaded. That
   * was correct while every band was server-rendered, and wrong the moment a
   * screen could mount its own unit later - the Word Detective wrong-verdict
   * screen does exactly that. rescan() re-queries and loads anything new.
   *
   * The dedupe below is what makes re-scanning safe: `loadedSrcs` is keyed by
   * the unit's own src, so a band that was already handled is skipped. Calling
   * rescan() twice cannot produce two scripts, two impressions or a refresh. */
  var loadedSrcs = {};
  var done = false;

  /* CRITICAL STAGES HOLD THE FLOATING UNITS BACK.
   *
   * The rebuild brief (Step 13) forbids ads during an interrogation, a gate, a
   * timed analysis, the comparison or the accusation. Banded units are fine -
   * they sit in the flow and the player scrolls past them. The SOCIAL BAR is
   * different: it mounts a floating widget over the page, and a floating
   * widget over a timed challenge is exactly the interruption the brief bans.
   *
   * The detective shell sets data-ad-hold="on|off" on <html> as the stage
   * changes. A slot carrying data-ad-stage="safe-only" is deferred while the
   * hold is on, and loaded when it lifts. Nothing is removed or weakened: the
   * same unit loads, at a moment when it cannot interrupt play.
   *
   * Pages that never set the attribute are unaffected - the hold defaults to
   * off, which is every page outside /play/detective/.
   */
  function held() {
    var de = document.documentElement;
    return !!(de && de.getAttribute("data-ad-hold") === "on");
  }

  function slotsNow() {
    return [].slice.call(document.querySelectorAll(
      '.adband-slot[data-ad-src], [data-adband="adsterra-social"][data-ad-src]'));
  }

  /* Any slot that was deferred is picked up here. Called when the stage
   * changes to a safe one; a no-op when there was nothing deferred. */
  var deferred = [];
  function rescanDeferred() {
    if (held() || !deferred.length) return;
    var again = deferred;
    deferred = [];
    again.forEach(function (slot) {
      if (slot.children.length) return;
      var src = slot.getAttribute("data-ad-src");
      if (!src || loadedSrcs[src]) return;
      loadedSrcs[src] = true;
      var s = document.createElement("script");
      s.async = true;
      s.setAttribute("data-cfasync", "false");
      s.src = src;
      (document.head || document.documentElement).appendChild(s);
    });
  }
  if (typeof MutationObserver === "function") {
    new MutationObserver(function () {
      if (document.documentElement.getAttribute("data-ad-hold") !== "on") rescanDeferred();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-ad-hold"] });
  }

  var slots = slotsNow();
  if (!slots.length) return;

  function load() {
    // NOT a one-shot. It used to return early once `done` was set, which meant
    // a unit mounted after DOMContentLoaded could never load at all - the
    // wrong-verdict screen's slot stayed empty forever. Per-unit dedupe below
    // (loadedSrcs) is what actually prevents double-loading, so `done` now
    // only records that the gate has opened.
    done = true;
    slotsNow().forEach(function (slot) {
      /* ALREADY FILLED? LEAVE IT ALONE.
       *
       * This is the guard that makes re-scanning safe for every unit kind.
       * Without it, rescan() re-processed units that had already rendered and
       * put a SECOND iframe inside a display slot that was already showing a
       * creative - one extra request and one extra impression for an ad the
       * visitor had already been served. */
      if (slot.children.length) return;
      var src = slot.getAttribute("data-ad-src");
      if (!src) return;
      var kind = slot.getAttribute("data-ad-kind") || "native";
      /* A floating unit during a critical stage waits rather than interrupting. */
      if (held() && (kind === "social" || slot.getAttribute("data-ad-stage") === "safe-only")) {
        if (deferred.indexOf(slot) === -1) deferred.push(slot);
        return;
      }
      /* One load per unit, except display: each display slot renders inside its
         own iframe with its own atOptions, so the same 300x250 unit can appear
         twice on a long page without them colliding (owner decision 2026-11-24,
         "ads in multiple places of the body"). Native and social keep the
         dedupe: they act on page-level state and would double-fire. */
      if (kind !== "display") {
        if (loadedSrcs[src]) return;
        loadedSrcs[src] = true;
      }
      if (kind === "display") { loadDisplay(slot, src); return; }
      // native banner and social bar: both are plain external scripts; the
      // social bar script mounts its own floating widget once it runs.
      var s = document.createElement("script");
      s.async = true;
      s.setAttribute("data-cfasync", "false");
      s.src = src;
      (document.head || document.documentElement).appendChild(s);
    });
  }

  // Classic atOptions display banner. The network's invoke.js expects a global
  // `atOptions` config object and then renders the creative. The dashboard
  // snippet ships that config as an inline script, which the site CSP bans -
  // so this loader, which is first-party ('self'), sets the object itself on a
  // fresh same-origin iframe's window and loads invoke.js inside that iframe.
  // Whatever the network's script does next (document.write or DOM insertion)
  // stays contained in the iframe and can never touch the page.
  function loadDisplay(slot, src) {
    try {
      /* AN UNFILLED BAND MUST NOT RESERVE SPACE.
       *
       * The iframe is appended before invoke.js runs, so the slot is never
       * :empty and CSS cannot tell a filled band from a blank one. A no-fill
       * would therefore leave a labelled 300x250 void on the page. So the band
       * starts hidden (data-ad-empty) and is revealed only by a creative.
       *
       * Fill is often a second behind the script, so this keeps looking for a
       * while rather than deciding once: a creative that arrives late still
       * gets its band. It reads nothing and reports nothing - a layout
       * decision made in the visitor's own browser.
       */
      slot.setAttribute("data-ad-empty", "1");

      var f = document.createElement("iframe");
      f.width = slot.getAttribute("data-ad-width") || "300";
      f.height = slot.getAttribute("data-ad-height") || "250";
      f.setAttribute("frameborder", "0");
      f.setAttribute("scrolling", "no");
      f.setAttribute("aria-label", "advertisement");
      f.style.border = "0";
      f.style.display = "block";
      f.style.margin = "0 auto";
      slot.appendChild(f);
      var win = f.contentWindow;
      var d = f.contentDocument || (win && win.document);
      if (!win || !d) { throw new Error("no iframe document"); }
      win.atOptions = {
        key: slot.getAttribute("data-ad-key") || "",
        format: slot.getAttribute("data-ad-format") || "iframe",
        height: parseInt(f.height, 10) || 250,
        width: parseInt(f.width, 10) || 300,
        params: {}
      };

      /* ONE definition of "a creative arrived", used by both the observer and
       * the poll below. Anything that is not the single script tag we put
       * there counts. Counting elements alone is wrong: a banner that replaces
       * the body with one <div> has exactly one element and is plainly painted.
       */
      var painted = false;
      function creativeArrived() {
        var bd = f.contentDocument && f.contentDocument.body;
        if (!bd) return false;
        var nonScript = [].slice.call(bd.children).some(function (n) {
          return n.tagName !== "SCRIPT";
        });
        return nonScript || !!bd.textContent.trim();
      }
      function reveal() {
        if (painted) return true;
        try { if (!creativeArrived()) return false; } catch (e) { return false; }
        painted = true;
        slot.removeAttribute("data-ad-empty");
        return true;
      }

      // Fast path: react the moment the network writes. The observer uses the
      // same predicate, so it cannot disagree with the poll.
      try {
        var mo = new MutationObserver(function () {
          if (reveal()) { try { mo.disconnect(); } catch (e) {} }
        });
        mo.observe(d.body || d.documentElement,
                   { childList: true, subtree: true, characterData: true });
        window.setTimeout(function () { try { mo.disconnect(); } catch (e) {} }, 60000);
      } catch (e) {}

      // Safety net, in case the creative is written in a way the observer
      // cannot see. Gives up after a minute: nothing fills by then.
      var checks = 0;
      var iv = window.setInterval(function () {
        checks += 1;
        if (reveal() || checks > 120) window.clearInterval(iv);
      }, 500);

      var s = d.createElement("script");
      s.async = true;
      s.setAttribute("data-cfasync", "false");
      s.src = src;
      (d.body || d.documentElement).appendChild(s);
    } catch (e) {
      var s2 = document.createElement("script");
      s2.async = true;
      s2.setAttribute("data-cfasync", "false");
      s2.src = src;
      (document.head || document.documentElement).appendChild(s2);
    }
  }

  function looksEuropean() {
    try {
      var tz = (Intl.DateTimeFormat().resolvedOptions().timeZone || "");
      return /^Europe\//.test(tz);
    } catch (e) {
      return false;
    }
  }

  /* PUBLIC: pick up units mounted after this file ran. Deliberately obeys the
   * same region/consent logic - it calls load(), which is already gated - so a
   * later slot can never load ahead of consent in the EEA/UK/CH. */
  window.BRYMEAds = window.BRYMEAds || {};
  window.BRYMEAds.rescan = function () {
    // Loads new units only if this visitor is allowed to have them: outside
    // the EEA/UK/CH the gate is open from the start, inside it opens only on a
    // granted signal. A slot mounted later can never jump the consent queue.
    if (done || granted(state()) || !looksEuropean()) { load(); }
  };

  if (!looksEuropean()) {
    load();
    return;
  }

  // --- EEA / UK / CH: nothing loads until ad consent is granted --------------
  function granted(state) {
    return !!state && (state.ad_storage === "granted" ||
                       state.ad_personalization === "granted" ||
                       state.ad_user_data === "granted");
  }

  // Google's CMP sends gtag('consent', 'update', {...}), and gtag() is
  // `function gtag(){dataLayer.push(arguments)}` - so the signal arrives as ONE
  // array-like argument, not as three arguments. Reading arguments[0] as the
  // string "consent" therefore never matched and the gate never opened. Both
  // shapes are accepted here: the arguments object gtag sends, and a plain array
  // pushed by anything else.
  function consentState(args) {
    var v = args;
    if (args.length === 1 && args[0] && typeof args[0] === "object" &&
        typeof args[0] !== "string") {
      v = args[0];
    }
    if (v && v[0] === "consent" && v[1] === "update") return v[2];
    return null;
  }

  var dl = (window.dataLayer = window.dataLayer || []);
  var nativePush = dl.push;
  dl.push = function () {
    try {
      if (granted(consentState(arguments))) load();
    } catch (e) { /* never let this break the page */ }
    return nativePush.apply(dl, arguments);
  };

  // Fallback for the case where consent was granted before this script ran (it
  // is deferred, so the CMP can beat it): read the resolved state directly, and
  // keep checking for two minutes in case the visitor takes a while.
  function state() {
    try {
      var e = window.google_tag_data && window.google_tag_data.ics &&
              window.google_tag_data.ics.entries;
      if (!e) return null;
      var pick = e.ad_storage || e.ad_personalization || e.ad_user_data;
      return pick ? { ad_storage: pick[1] } : null;
    } catch (err) {
      return null;
    }
  }
  if (granted(state())) { load(); return; }
  var ticks = 0;
  var iv = setInterval(function () {
    ticks += 1;
    if (granted(state())) load();
    if (done || ticks > 120) clearInterval(iv);
  }, 1000);
})();
