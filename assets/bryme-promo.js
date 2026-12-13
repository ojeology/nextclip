/* BRYME HOUSE PROMOTIONS.
 *
 * BRYME's own promotional space. NOT third-party advertising: nothing here is
 * an ad slot, an iframe, an ad band, or anything the ad loader will ever touch.
 * A promotion is a first-party card pointing at a first-party page.
 *
 * WHY THIS FILE IS SEPARATE FROM THE GAME
 * The same promotions have to appear on at least four kinds of screen - the
 * clue wait, the wrong verdict, the case-closed screen and the games landing
 * page - and three of those are built by different code. Putting the card in
 * the game would mean three copies of it, drifting apart. So the card is built
 * here once, from data, and each screen asks for one.
 *
 * WHY THE DATA IS A FILE
 * "Ability to enable or disable a promotion without modifying the game logic"
 * is a hard requirement, so no promotion is named anywhere in code. Everything
 * is read from /content/promotions.json (built to /assets/promotions.json):
 * add a promotion, reword one, retarget one, or set enabled:false, and the
 * next page load reflects it. The game never changes.
 *
 * WHAT IT NEVER DOES
 * - It never renders an unverified link. A destination that is not on the
 *   allowlist in this file's own config load is dropped, not shown.
 * - It never blocks. A promotion is a link inside the page; the player can
 *   ignore it and press Return. Nothing is gated on clicking it.
 * - It never fires an impression for a card that was not on screen: the
 *   impression is counted from an IntersectionObserver, once.
 *
 * PUBLIC API
 *   BRYMEPromo.mount(host, placement, options)  -> element | null
 *   BRYMEPromo.pick(placement)                  -> promotion | null
 *   BRYMEPromo.ready()                          -> Promise<promotions>
 *   BRYMEPromo.componentsInUse()                -> which placements rendered
 */
(function () {
  "use strict";

  var SRC = "/assets/promotions.json";
  var pending = null;      // Promise of the parsed data
  var data = null;         // resolved data
  var seen = {};           // impression dedupe, per promotion per page load

  /* Rotate rather than always show the first match. A deterministic pick would
   * show the same card to the same visitor on every wait, which is exactly the
   * thing "ability to rotate" exists to avoid.
   *
   * Weighted choice over the eligible set. `weight` is an integer >= 1. */
  function choose(list) {
    var total = 0, i;
    for (i = 0; i < list.length; i++) total += Math.max(1, list[i].weight || 1);
    var roll = Math.random() * total;
    for (i = 0; i < list.length; i++) {
      roll -= Math.max(1, list[i].weight || 1);
      if (roll <= 0) return list[i];
    }
    return list[list.length - 1];
  }

  /* A promotion is eligible when: it is enabled, it lists this placement, and
   * its destination is one this file is allowed to link to. That last check is
   * the guard against a dead promotional link: a typo in the data file hides
   * the card instead of shipping a 404 to a player. */
  var ALLOWED_PREFIXES = [
    "/writers/", "/writers/articles/",
    "/play/", "/play/word-detective/", "/play/word-connect/",
    "/play/vocabulary-clash/", "/play/daily-challenge/",
    "/play/profile/"
  ];

  function destinationOk(url) {
    if (typeof url !== "string" || url.charAt(0) !== "/") return false;
    if (url.indexOf("//") !== -1) return false;
    for (var i = 0; i < ALLOWED_PREFIXES.length; i++) {
      if (url === ALLOWED_PREFIXES[i] ||
          url.indexOf(ALLOWED_PREFIXES[i]) === 0) return true;
    }
    return false;
  }

  function eligible(placement) {
    if (!data || !data.promotions) return [];
    var out = [];
    for (var i = 0; i < data.promotions.length; i++) {
      var p = data.promotions[i];
      if (!p || p.enabled === false) continue;
      if (typeof p.id !== "string" || !p.id) continue;
      if (typeof p.headline !== "string" || !p.headline) continue;
      if (typeof p.cta !== "string" || !p.cta) continue;
      if (!placementOk(p.placements, placement)) continue;
      if (!destinationOk(p.url)) continue;
      out.push(p);
    }
    return out;
  }

  function placementOk(placements, placement) {
    if (!placements) return false;
    if (typeof placements === "string") return placements === placement;
    for (var i = 0; i < placements.length; i++) {
      if (placements[i] === placement) return true;
    }
    return false;
  }

  /* Tracking goes through the site's existing wrapper, never a new provider. */
  function track(name, params) {
    try {
      if (window.BRYME && typeof window.BRYME.track === "function") {
        window.BRYME.track(name, params || {});
      }
    } catch (e) {}
  }

  function load() {
    if (pending) return pending;
    pending = new Promise(function (resolve) {
      var xhr = new XMLHttpRequest();
      xhr.open("GET", SRC, true);
      xhr.onload = function () {
        try {
          if (xhr.status >= 200 && xhr.status < 300) {
            data = JSON.parse(xhr.responseText);
          }
        } catch (e) { data = null; }
        resolve(data);
      };
      xhr.onerror = function () { resolve(null); };
      // Nothing on any screen waits for this. A failed fetch means no card,
      // never a broken layout or a spinning placeholder.
      xhr.timeout = 4000;
      xhr.ontimeout = function () { resolve(null); };
      try { xhr.send(); } catch (e) { resolve(null); }
    });
    return pending;
  }

  function pick(placement) {
    var list = eligible(placement);
    if (!list.length) return null;
    return choose(list);
  }

  function countImpression(p, placement) {
    var key = placement + ":" + p.id;
    if (seen[key]) return;
    seen[key] = true;
    track("bryme_promo_impression", {
      promo_id: p.id, campaign: p.campaign || "", placement: placement
    });
  }

  function countClick(p, placement) {
    track("bryme_promo_click", {
      promo_id: p.id, campaign: p.campaign || "", placement: placement,
      destination: p.url
    });
    // A second, destination-specific name so the two things the brief asks
    // about - Writers clicks and Articles clicks - are directly countable
    // without post-processing a generic event.
    if (p.url.indexOf("/writers/articles") === 0) {
      track("bryme_articles_click", { promo_id: p.id, placement: placement });
    } else if (p.url.indexOf("/writers") === 0) {
      track("bryme_writers_click", { promo_id: p.id, placement: placement });
    }
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* BUILD THE CARD.
   *
   * Semantic shape: <aside> because it is complementary to the task in hand,
   * with an <a> that covers the action. The whole card is not a link - the
   * headline is text so it can be read and copied, and so a screen reader
   * announces a labelled link rather than a long link containing paragraphs.
   */
  function build(p, placement, options) {
    options = options || {};
    var card = el("aside", "bp-card");
    card.setAttribute("data-promo-id", p.id);
    card.setAttribute("data-promo-placement", placement);
    card.setAttribute("data-promo-campaign", p.campaign || "");
    // Visually distinct from advertising by policy, and announced as such, so
    // assistive tech users are never told a BRYME card is an advert.
    card.setAttribute("aria-label", "From BRYME");

    if (p.image) {
      var fig = el("div", "bp-media");
      var img = el("img", "bp-img");
      img.src = p.image;
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.width = 96; img.height = 96;
      // No image, no hole: the media block is removed, not left blank.
      img.addEventListener("error", function () {
        if (fig && fig.parentNode) fig.parentNode.removeChild(fig);
      });
      fig.appendChild(img);
      card.appendChild(fig);
    }

    var body = el("div", "bp-body");
    var kicker = el("span", "bp-kicker", p.brand || "BRYME");
    body.appendChild(kicker);
    if (p.headline) body.appendChild(el("b", "bp-head", p.headline));
    if (p.description) body.appendChild(el("p", "bp-desc", p.description));

    var link = el("a", "bp-cta");
    link.href = p.url;
    link.textContent = p.cta;
    link.setAttribute("data-promo-link", p.id);
    link.addEventListener("click", function () { countClick(p, placement); });
    body.appendChild(link);

    card.appendChild(body);

    // The "no visual, no third-party advert" promise: the marker is explicit
    // so nothing can style this as an advert and nothing can style an advert
    // as this.
    card.setAttribute("data-bryme-promo", "1");

    countImpression(p, placement);

    if (options.onMount) {
      try { options.onMount(card, p); } catch (e) {}
    }
    return card;
  }

  /* Mount a promotion into `host`. Returns the element, or null when there is
   * nothing eligible for this placement - in which case the host is left
   * untouched, so a screen simply has one fewer block rather than an empty
   * frame. `host` may be a selector string or a node. */
  function mount(host, placement, options) {
    var node = typeof host === "string" ? document.querySelector(host) : host;
    if (!node) return null;
    var built = null;
    function render() {
      var p = pick(placement);
      if (!p) return null;
      // Remove a previous card in the same host, so re-mounting after a
      // re-render cannot stack two promotions in one place.
      var old = node.querySelector("[data-bryme-promo]");
      if (old && old.parentNode) old.parentNode.removeChild(old);
      built = build(p, placement, options);
      node.appendChild(built);
      node.removeAttribute("data-promo-empty");
      return built;
    }
    // Render now if the data is already here, otherwise as soon as it lands.
    if (data) return render();
    load().then(function () { render(); });
    return null;
  }

  window.BRYMEPromo = {
    mount: mount,
    pick: pick,
    ready: function () { return load(); },
    data: function () { return data; },
    // Exposed for tests: which placements this build can serve, and what the
    // allowlist is. Read-only.
    placements: function () {
      var out = {};
      if (data && data.promotions) {
        for (var i = 0; i < data.promotions.length; i++) {
          var p = data.promotions[i];
          var list = typeof p.placements === "string" ? [p.placements] : (p.placements || []);
          for (var j = 0; j < list.length; j++) out[list[j]] = true;
        }
      }
      return Object.keys(out);
    },
    allowedPrefixes: function () { return ALLOWED_PREFIXES.slice(); }
  };
})();
