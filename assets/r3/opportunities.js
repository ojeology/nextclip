/* BRYME R3 — homepage discovery filter.
 *
 * The page ships twelve cards and one JSON array (every record). This file
 * renders the rest as the reader asks for them, and keeps the filter state in
 * the URL so a filtered view can be linked to and reached with the back
 * button. No dependencies, no network calls, no data leaving the browser.
 *
 * Every node is built with createElement and textContent: publication names
 * contain ampersands, curly quotes and bullets, and string-concatenated HTML
 * is how a name ends up as markup.
 */
(function () {
  "use strict";

  var grid = document.getElementById("r3-grid");
  var dataEl = document.getElementById("r3-data");
  if (!grid || !dataEl) return;

  var ALL;
  try { ALL = JSON.parse(dataEl.textContent); } catch (e) { return; }
  if (!Array.isArray(ALL)) return;

  var form = document.getElementById("r3-filters");
  var q = document.getElementById("tm-q");
  var country = document.getElementById("r3-country");
  var type = document.getElementById("r3-type");
  var pay = document.getElementById("r3-pay");
  var status = document.getElementById("r3-status");
  var countEl = document.getElementById("r3-count");
  var emptyEl = document.getElementById("r3-empty");
  var moreBtn = document.getElementById("r3-show");

  var PAGE = 12;
  var shown = PAGE;
  var STATUS_GROUP = {
    open: ["open", "rolling"],
    upcoming: ["upcoming", "deadline"],
    closed: ["closed"]
  };
  var LABEL = {
    open: "Open now", rolling: "Rolling", upcoming: "Opens soon",
    deadline: "Window closing", closed: "Closed", unknown: "Needs re-check"
  };
  var CLS = {
    open: "is-open", rolling: "is-open", upcoming: "is-soon",
    deadline: "is-soon", closed: "is-closed", unknown: "is-unknown"
  };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function matches(r) {
    if (q && q.value.trim()) {
      var needle = q.value.trim().toLowerCase();
      var hay = (r.n + " " + (r.t || []).join(" ") + " " + r.c + " " + (r.x || "")).toLowerCase();
      if (hay.indexOf(needle) === -1) return false;
    }
    if (country && country.value && r.b !== country.value) return false;
    if (type && type.value && (r.t || []).indexOf(type.value) === -1) return false;
    if (pay && pay.checked && !r.p) return false;
    if (status && status.value) {
      var group = STATUS_GROUP[status.value] || [status.value];
      if (group.indexOf(r.st) === -1) return false;
    }
    return true;
  }

  function card(r) {
    var a = el("article", "r3-card");
    var h3 = el("h3");
    var link = el("a", null, r.n);
    link.href = r.u;
    h3.appendChild(link);
    a.appendChild(h3);

    a.appendChild(el("p", "r3-card-type", (r.t || []).slice(0, 3).join(" \u00b7 ") || "Type not stated"));

    var facts = el("div", "r3-card-facts");
    var st = el("span", "r3-status " + (CLS[r.st] || "is-unknown"), LABEL[r.st] || "Needs re-check");
    facts.appendChild(st);
    facts.appendChild(r.p ? el("span", "r3-rate", r.r) : el("span", "r3-rate is-none", "Rate not stated"));
    a.appendChild(facts);

    a.appendChild(el("p", "r3-card-meta", r.c + " \u00b7 verified " + (r.vd || "date not recorded")));
    a.appendChild(el("p", "r3-card-x", r.x || ""));

    var go = el("a", "r3-card-go");
    go.href = r.u;
    go.appendChild(document.createTextNode("Read the dossier "));
    var arrow = el("span", null, "\u2192");
    arrow.setAttribute("aria-hidden", "true");
    go.appendChild(arrow);
    a.appendChild(go);
    return a;
  }

  function render() {
    var found = ALL.filter(matches);
    var slice = found.slice(0, shown);
    grid.textContent = "";
    var frag = document.createDocumentFragment();
    for (var i = 0; i < slice.length; i++) frag.appendChild(card(slice[i]));
    grid.appendChild(frag);

    if (countEl) {
      countEl.textContent = "";
      var b = el("b", null, String(found.length));
      countEl.appendChild(b);
      countEl.appendChild(document.createTextNode(
        (found.length === 1 ? " publication" : " publications") + " match"));
    }
    if (emptyEl) emptyEl.hidden = found.length !== 0;
    if (moreBtn) {
      moreBtn.hidden = found.length <= shown;
      moreBtn.textContent = "Show " + Math.min(PAGE, Math.max(found.length - shown, 0)) + " more";
    }
    syncURL(found.length);
  }

  function syncURL(n) {
    if (!window.history || !history.replaceState) return;
    var params = new URLSearchParams();
    if (q && q.value.trim()) params.set("q", q.value.trim());
    if (country && country.value) params.set("country", country.value);
    if (type && type.value) params.set("type", type.value);
    if (pay && pay.checked) params.set("pay", "1");
    if (status && status.value) params.set("status", status.value);
    var qs = params.toString();
    try {
      history.replaceState(null, "", qs ? "?" + qs + "#opportunities" : location.pathname + location.hash);
    } catch (e) { /* file:// or blocked: filters still work, URL just stays put */ }
  }

  function restore() {
    var params = new URLSearchParams(location.search);
    if (q && params.get("q")) q.value = params.get("q");
    if (country && params.get("country")) country.value = params.get("country");
    if (type && params.get("type")) type.value = params.get("type");
    if (pay && params.get("pay") === "1") pay.checked = true;
    if (status && params.get("status")) status.value = params.get("status");
  }

  if (moreBtn) {
    moreBtn.addEventListener("click", function () {
      shown += PAGE;
      render();
    });
  }
  if (form) {
    form.addEventListener("input", function () { shown = PAGE; render(); });
    form.addEventListener("change", function () { shown = PAGE; render(); });
    form.addEventListener("submit", function (ev) { ev.preventDefault(); shown = PAGE; render(); });
  }

  restore();
  render();
})();
