/* BRYME site chrome: slide-out sidebar + static section navs.
   External file (CSP disallows inline scripts). Progressive enhancement only. */
(function () {
  "use strict";

  /* ---------------- Easy sidebar (drawer) ---------------- */
  var drawer = document.getElementById("site-drawer");
  var backdrop = document.getElementById("drawer-backdrop");
  var toggles = document.querySelectorAll("[data-drawer-open]");
  var closers = document.querySelectorAll("[data-drawer-close]");

  function openDrawer() {
    if (!drawer) return;
    drawer.classList.add("open");
    if (backdrop) backdrop.classList.add("show");
    document.body.classList.add("drawer-open");
    drawer.setAttribute("aria-hidden", "false");
    setExpanded(true);
    var first = drawer.querySelector("a,button");
    if (first && window.innerWidth > 640) first.focus();
  }
  function closeDrawer() {
    if (!drawer) return;
    drawer.classList.remove("open");
    if (backdrop) backdrop.classList.remove("show");
    document.body.classList.remove("drawer-open");
    drawer.setAttribute("aria-hidden", "true");
    setExpanded(false);
  }
  /* Batch 14g (pre-domain gate §24): keep every toggle's aria-expanded in
     sync with the drawer state — the visual state changed but the ARIA
     state never did, so assistive tech always heard "collapsed". */
  function setExpanded(v) {
    toggles.forEach(function (b) { b.setAttribute("aria-expanded", v ? "true" : "false"); });
  }

  toggles.forEach(function (b) { b.addEventListener("click", openDrawer); });
  closers.forEach(function (b) { b.addEventListener("click", closeDrawer); });
  if (backdrop) backdrop.addEventListener("click", closeDrawer);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeDrawer();
  });
  /* Close when a link inside is chosen. */
  if (drawer) {
    drawer.addEventListener("click", function (e) {
      var a = e.target.closest("a");
      if (a) closeDrawer();
    });
  }

  /* ---------------- Section navs ----------------
     These bars are navigation, not decoration. They no longer drift on their
     own (that made text unreadable and moved links out from under the cursor).
     The only motion left is functional: bring the current page's link into
     view so "you are here" is visible on a narrow screen. */
  function setupNav(nav) {
    if (!nav || nav.dataset.navReady) return;
    nav.dataset.navReady = "1";
    var current = nav.querySelector('[aria-current="page"]');
    if (!current) return;
    if (nav.scrollWidth <= nav.clientWidth + 2) return;
    /* Bring the active link into view, and open the bar on a whole label.
       The bar always holds more than fits (22 subject links, 2,257px at a
       1,440px viewport), so some end is always off-screen. Centring the current
       link scrolled 740px and cut the first two labels mid-word ("...r path",
       "...you want to write?"); scrolling the bare minimum still cuts one. The
       fix is to snap the offset to a link boundary: scroll as little as
       possible while the current link stays fully visible, then add one link of
       headroom so the row starts on a word. Nothing is ever truncated by a bare
       hard edge, and the fade marks the side the list continues past.

       INSTANT, not smooth: the bar sets scroll-behavior:smooth for
       user-initiated scrolling, and an animated jump on load is exactly the
       drifting navigation the motion gate forbids. */
    /* Bring the active link into view with the LEAST movement that does it.
       This bar holds 22 subject links (2,257px) and can never fit a laptop, so
       one end is always off-screen and some label is always partly clipped at
       that edge - that is what a scrolling tab bar is. The old code centred the
       current link, which scrolled 740px and cut two labels mid-word at the
       left. Minimal scroll parks the current link just inside the right edge
       and leaves exactly one partial label under a fading edge, which reads as
       "the list continues" rather than as a rendering fault.

       INSTANT, not smooth: the bar sets scroll-behavior:smooth for
       user-initiated scrolling, and an animated jump on load is exactly the
       drifting navigation the motion gate forbids. */
    var left = current.offsetLeft;
    var right = left + current.offsetWidth;
    var limit = nav.scrollWidth - nav.clientWidth;
    var pad = 24;
    var target = Math.min(Math.max(right + pad - nav.clientWidth, 0), limit);
    if (left - pad < target) target = Math.min(Math.max(left - pad, 0), limit);
    nav.style.scrollBehavior = "auto";
    nav.scrollLeft = target;
    nav.style.scrollBehavior = "";
    var shell = nav.closest(".section-nav-shell");
    if (shell) shell.classList.toggle("is-scrolled", nav.scrollLeft > 8);
  }
  document.querySelectorAll(".section-nav").forEach(setupNav);
})();

