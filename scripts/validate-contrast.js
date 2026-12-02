#!/usr/bin/env node
"use strict";
/**
 * BRYME contrast + navigation-motion gate.
 *
 * Added after a regression shipped in which the shared section nav painted a
 * near-black animated gradient underneath near-black link text: the contrast
 * ratio oscillated down to 1.02:1 and the navigation became unreadable as it
 * moved. Nothing in the release gates caught it, so this file exists to make
 * that class of bug fail the build.
 *
 * It asserts, in a real browser, across mobile/tablet/desktop:
 *   1. Every measured text/background pair meets WCAG AA (4.5:1 normal,
 *      3:1 large), with translucent layers correctly alpha-composited.
 *   2. Navigation does not animate or auto-scroll on its own.
 *   3. The country filter is a static selection control, not a moving bar.
 *   4. A home link is present in the header of every page.
 *
 * Usage: node scripts/validate-contrast.js
 */
const net = require("net");
const path = require("path");
const { spawn } = require("child_process");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const failures = [];
const check = (ok, msg) => { if (!ok) failures.push(msg); };

/* Owner-mandated monetisation; intercepted so a contrast audit measures the
   site's own paint rather than whatever creative an ad network served.

   googlesyndication/googleadservices/doubleclick were added to match
   validate-browser.js: site.config.json -> adsense.enabled injects the
   pagead2.googlesyndication.com loader into <head> on every page. Without them
   this gate made a REAL request to Google on every render case, so the audit
   depended on a third-party network being reachable and could measure live ad
   creative instead of the site's own paint. Fulfilling the loader with an empty
   body keeps adsbygoogle from ever running. www.google.com is deliberately NOT
   listed, so a genuine google.com leak still fails the gate. */
const AD_HOSTS = /(?:profitableratecpmnetwork|highrevenueformat|monetag|highperformanceformat|n6wxm|nap5k|propellerads|googlesyndication|googleadservices|doubleclick|googletagmanager|google-analytics)\./i;
/* Answer ad requests with a benign empty payload rather than aborting them. An
   abort makes Chromium log a failed request, which surfaces as a net::ERR_FAILED
   console error on every page - an artifact of the harness, not a defect in the
   site, and validate-browser fails on any console error. Fulfilling with an empty
   body of the right type keeps the run clean, deterministic and offline-safe
   while still never letting the ad network's own code execute. Images get a real
   1x1 transparent GIF so nothing reports a broken-image decode error. */
const AD_BLANK_GIF=Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7","base64");
function adFulfill(rt){const image=rt.request().resourceType()==="image";
 return rt.fulfill({status:200,contentType:image?"image/gif":"application/javascript",body:image?AD_BLANK_GIF:""});}

/* Routed scheme: the writers' pages live under /writers/. The family hub at "/"
   is not sampled here because it carries the family navigation rather than the
   writers' one; validate-http.js asserts it instead. All 16 verified present
   under public/writers/ at 563f734. */
const ROUTES = [
  "/writers/", "/writers/writing/", "/writers/learn/", "/writers/tools/",
  "/writers/glossary/", "/writers/templates/", "/writers/checklists/",
  "/writers/problems/", "/writers/search/", "/writers/guides/",
  "/writers/tested/", "/writers/about/", "/writers/writing/the-republic/",
  "/writers/guides/how-to-write-a-pitch/",
  "/writers/learn/writing-basics/sentence-basics/", "/writers/tools/word-counter/",
];

const THEMES = ["light", "dark"];

const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1440, height: 1000 },
];

/* ---- colour maths (WCAG 2.1) ---- */
const parse = (c) => {
  const m = String(c).match(/[\d.]+/g);
  if (!m) return null;
  return { r: +m[0], g: +m[1], b: +m[2], a: m.length > 3 ? +m[3] : 1 };
};
const over = (fg, bg) => ({
  r: fg.r * fg.a + bg.r * (1 - fg.a),
  g: fg.g * fg.a + bg.g * (1 - fg.a),
  b: fg.b * fg.a + bg.b * (1 - fg.a),
  a: 1,
});
const lum = (c) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
};
const ratio = (a, b) => {
  const la = lum(a), lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
    s.on("error", reject);
  });
}
async function ready(url) {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(url)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start");
}

(async () => {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ["server/server.js"], {
    cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" }, stdio: "ignore",
  });
  let browser;
  let measured = 0;

  try {
    await ready(base + "/healthz");
    browser = await chromium.launch({ headless: true });

    for (const theme of THEMES)
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height }, serviceWorkers: "block",
        colorScheme: theme,
      });
      await context.route(AD_HOSTS, adFulfill);
      /* Seed the remembered choice so assets/theme.js paints the theme we
         are auditing, before any page script or first paint. */
      await context.addInitScript((t) => {
        try { localStorage.setItem("bryme-theme", t); } catch (e) { /* ignore */ }
      }, theme);
      const page = await context.newPage();

      for (const route of ROUTES) {
        const label = `${theme} ${vp.name} ${route}`;
        /* The same empty-render flake validate-browser.js documents (it retries a
           route when title/H1/text are missing). When it lands here every colour
           sample is absent and the run reports a single unexplained failure, so
           this retries once on the same signal before measuring anything. */
        for (let attempt = 0; attempt < 2; attempt++) {
          await page.goto(base + route, { waitUntil: "networkidle", timeout: 20000 });
          const rendered = await page.evaluate(() =>
            document.querySelector("h1") || (document.querySelector("main") || {}).innerText);
          if (rendered) break;
        }
        const painted = await page.evaluate(() =>
          document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light");
        check(painted === theme,
          `${label}: theme toggle did not apply (painted ${painted}, expected ${theme})`);
        const toggle = await page.evaluate(() => {
          const b = document.querySelector("[data-theme-toggle]");
          if (!b) return null;
          return {
            pressed: b.getAttribute("aria-pressed"),
            label: b.getAttribute("aria-label") || "",
            inMainNav: !!b.closest(".main-nav"),
          };
        });
        check(!!toggle, `${label}: no theme toggle in the header`);
        if (toggle) {
          check(toggle.pressed === (theme === "dark" ? "true" : "false"),
            `${label}: theme toggle aria-pressed is "${toggle.pressed}"`);
          check(/theme/i.test(toggle.label), `${label}: theme toggle has no descriptive label`);
          check(!toggle.inMainNav, `${label}: theme toggle must sit outside .main-nav`);
        }

        /* ---------- 1. contrast ---------- */
        const samples = await page.evaluate(() => {
          function layers(el) {
            if (getComputedStyle(el).backgroundImage !== "none") return null;
            const out = [];
            let n = el;
            while (n) {
              const cs = getComputedStyle(n);
              out.push(cs.backgroundColor);
              const m = cs.backgroundColor.match(/[\d.]+/g);
              const a = m && m.length > 3 ? parseFloat(m[3]) : 1;
              if (a >= 1) break;
              n = n.parentElement;
            }
            return out;
          }
          const SELECTORS = [
            ['.section-nav a:not([aria-current])', 'section-nav link'],
            ['.section-nav a[aria-current="page"]', 'section-nav active'],
            ['.breadcrumb', 'breadcrumb text'],
            ['.breadcrumb a', 'breadcrumb link'],
            ['#country-select', 'country select'],
            ['.country-filter-label', 'filter label'],
            ['.country-filter-hint', 'filter hint'],
            ['.country-reset', 'reset button'],
            ['#filter-note', 'filter status'],
            ['.home-link', 'home icon'],
            ['.main-nav a[aria-current="page"]', 'header nav active'],
            ['.main-nav a:not(.nav-cta):not([aria-current])', 'header nav link'],
            ['.nav-cta', 'header CTA'],
            ['.job-card-title a', 'card title'],
            ['.job-card-sub', 'card subtitle'],
            ['.verify-badge.country', 'country badge'],
            ['.bottom-nav a', 'bottom nav'],
            ['.foot-col a', 'footer link'],
            ['.prose p', 'body text'],
            ['.hero-copy', 'hero copy'],
          ];
          const out = [];
          for (const [sel, name] of SELECTORS) {
            const el = document.querySelector(sel);
            if (!el || !el.getClientRects().length) continue;
            const cs = getComputedStyle(el);
            const L = layers(el);
            if (!L) continue;
            const size = parseFloat(cs.fontSize);
            const bold = parseInt(cs.fontWeight, 10) >= 700;
            out.push({ name, color: cs.color, layers: L, large: size >= 24 || (size >= 18.66 && bold) });
          }
          return out;
        });

        for (const s of samples) {
          let bg = { r: 255, g: 255, b: 255, a: 1 };
          for (let i = s.layers.length - 1; i >= 0; i--) {
            const p = parse(s.layers[i]);
            if (p) bg = over(p, bg);
          }
          const fg = parse(s.color);
          if (!fg) continue;
          const cr = ratio(fg, bg);
          const need = s.large ? 3 : 4.5;
          measured++;
          check(cr >= need, `${label}: ${s.name} contrast ${cr.toFixed(2)}:1 (needs ${need}:1)`);
        }

        /* ---------- 2. navigation must not move on its own ---------- */
        const motion = await page.evaluate(() => {
          const navs = [...document.querySelectorAll(".section-nav, .country-filter")];
          return navs.map((n) => {
            const cs = getComputedStyle(n);
            return {
              cls: n.className,
              animation: cs.animationName,
              bgImage: cs.backgroundImage !== "none",
              scrollLeft: n.scrollLeft,
            };
          });
        });
        for (const m of motion) {
          check(m.animation === "none", `${label}: "${m.cls}" has CSS animation "${m.animation}"`);
          check(!m.bgImage, `${label}: "${m.cls}" uses a gradient/image background behind text`);
        }
        if (motion.length) {
          await page.waitForTimeout(1500);
          const after = await page.evaluate(() =>
            [...document.querySelectorAll(".section-nav, .country-filter")].map((n) => n.scrollLeft));
          after.forEach((v, i) => {
            check(v === motion[i].scrollLeft,
              `${label}: "${motion[i].cls}" auto-scrolled (${motion[i].scrollLeft} -> ${v})`);
          });
        }

        /* ---------- 3. home link in the header ---------- */
        const home = await page.evaluate(() => {
          const a = document.querySelector("header .home-link");
          if (!a) return null;
          const r = a.getBoundingClientRect();
          return { href: new URL(a.href).pathname, w: r.width, h: r.height,
                   label: a.getAttribute("aria-label"), svg: !!a.querySelector("svg") };
        });
        check(home !== null, `${label}: no home link in header`);
        if (home) {
          /* Routed scheme: on a writers' page the home link points at the writers'
             homepage, not the family hub. Asserting "/" here predates routing. */
          check(home.href === "/writers/", `${label}: home link points to ${home.href}`);
          check(home.svg, `${label}: home link has no icon`);
          check(home.label && home.label.trim().length > 0, `${label}: home link has no accessible name`);
          check(home.w >= 24 && home.h >= 24, `${label}: home tap target ${Math.round(home.w)}x${Math.round(home.h)} < 24px`);
        }

        /* ---------- 4. the country filter is a real selection control ---------- */
        if (route === "/writers/writing/") {
          const f = await page.evaluate(() => {
            const s = document.getElementById("f-country") || document.getElementById("country-select");
            if (!s) return null;
            return {
              tag: s.tagName,
              options: [...s.querySelectorAll("option")].map((o) => o.value),
              groups: [...s.querySelectorAll("optgroup")].map((g) => g.label),
              insideMovingBar: !!s.closest(".section-nav"),
            };
          });
          check(f !== null, `${label}: country filter control missing`);

          // Brief §6: the whole facet panel, not just the country control.
          const facets = await page.evaluate(() => {
            const ids = ["f-q","f-country","f-cmode","f-type","f-status","f-pay","f-words","f-sort","f-global"];
            return ids.map((id) => {
              const el = document.getElementById(id);
              if (!el) return { id, missing: true };
              const lab = document.querySelector(`label[for="${id}"]`);
              const named = !!(lab && lab.textContent.trim()) ||
                            !!el.getAttribute("aria-label") ||
                            !!el.closest("label");
              return { id, missing: false, named, inMovingBar: !!el.closest(".section-nav") };
            });
          });
          for (const fx of facets) {
            check(!fx.missing, `${label}: facet control #${fx.id} missing`);
            if (!fx.missing) {
              check(fx.named, `${label}: facet control #${fx.id} has no accessible name`);
              check(!fx.inMovingBar, `${label}: facet control #${fx.id} sits inside a scrolling nav bar`);
            }
          }
          if (f) {
            check(f.tag === "SELECT", `${label}: country filter is <${f.tag}>, not a selection control`);
            check(!f.insideMovingBar, `${label}: country filter sits inside a scrolling nav bar`);
            check(f.options.includes("all"), `${label}: no "All countries" reset option`);
            check(f.options.includes("international"), `${label}: no worldwide/no-restriction option`);
            check(f.groups.length >= 3, `${label}: filter not grouped by region (${f.groups.length} groups)`);
          }
        }
      }
      await context.close();
    }

    console.log(JSON.stringify({
      ok: failures.length === 0,
      themes: THEMES,
      routes: ROUTES.length,
      viewports: VIEWPORTS.map((v) => `${v.width}x${v.height}`),
      contrastPairsMeasured: measured,
      standard: "WCAG 2.1 AA (4.5:1 normal, 3:1 large)",
      failures: failures.slice(0, 5000),
    }, null, 2));
    if (failures.length) process.exitCode = 1;
  } catch (e) {
    console.error(e.stack || e);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    child.kill("SIGTERM");
  }
})();
