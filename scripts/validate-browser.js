#!/usr/bin/env node
"use strict";
const fs=require("fs"),net=require("net"),path=require("path"),{spawn}=require("child_process");
const {chromium}=require("playwright");
const ROOT=path.resolve(__dirname,"..");
/* The published artifact uses the routed scheme: build-routing.py prefixes every
   writers' route with /writers/ and adds the family hub at /. The allowlist
   artifact still holds the unprefixed routes, so map them the same way routing
   does. Verified: all 509 map to a real file under public/writers/. 
   Image settling: after networkidle the page waits (up to 4s) for every <img>
   already in the DOM to fire load or error before the assertions run. Under
   concurrency 6 a 22 KB PNG can still be in flight when networkidle fires, which
   produced a one-page "broken images /assets/brand/bryme-mark.png" failure on
   2026-09-30 that did not reproduce. The wait cannot mask a real defect: an
   image that 404s fires its error event, resolves the wait, and is still
   reported as broken.

   Lazy images (2026-11-22): the settle wait originally raced an image that
   had not started loading at all. A below-the-fold <img loading="lazy"> is
   not fetched until it nears the viewport, so `complete` stayed false and
   three figure images on one article and a related-card image on another
   were reported as broken. The fix does not relax the assertion: before the
   wait, every lazy image is flipped to loading="eager" so the browser starts
   the fetch, and a 404 still fires its error event and is still reported.

   Empty-render retry (2026-10-01): the same concurrency produced a different
   one-page flake once the desk grew to 661 routes. A route would come back HTTP
   200 with a completely empty document - no title, no H1, no stylesheet, no text
   - and every assertion for that route failed at once. It was never the same route
   twice: first /writers/writing/psyche-first-person/, then /writers/writing/booth/
   and /writers/writing/strange-horizons-fiction/ on the next run. Each was checked
   by hand afterwards and served 31 KB with h1=1 and ~8,000 characters of body text
   in isolation, so the pages were fine and the renderer had hiccuped.

   The retry is narrow on purpose: it fires when any one of title, H1 or main text
   is missing (widened 2026-12-02: the empty document was arriving with a <title>
   already attached and nothing else, so the all-three test - not any-one - let it
   through and reported H1 0 on a page that serves 9,916 characters when asked
   again), and it re-navigates once. A page that is genuinely
   broken is broken twice and still fails every assertion, so this cannot mask a
   real defect - it only stops a renderer blip from failing the gate. The count and
   the routes that needed it are reported as emptyRenderRetries / recoveredRoutes so
   a rising number is visible rather than silently absorbed.

   Navigation budget (2026-10-03): the goto networkidle budget widened 15s -> 30s,
   and the default concurrency settled at 4 (was 6). On slower build containers
   six parallel loads made one random route per run time out on navigation; at 4
   the same sweep is clean while barely slower.
   A third sibling of the same flake family appeared - a random single route per
   run timing out on navigation (never the same route twice, pages verified fine),
   on slower build containers. Widening the budget changes no assertion: status,
   render, script, resource and console checks are exactly as strict as before.
*/
// /play/ is not under /writers/ - it is its own property at the domain root.
const routed=r=>r==="/"?"/writers/":r.startsWith("/play/")?r:"/writers"+r;
const routes=JSON.parse(fs.readFileSync(path.join(ROOT,"content/index-allowlist.json"),"utf8")).routes.map(routed);
const failures=[];const check=(ok,msg)=>{if(!ok)failures.push(msg)};let recovered=0;const recoveredRoutes=[];
/* Owner-mandated monetisation: Monetag In-Page Push (zone 11966342) and Vignette
   (zone 11966367), appended on every eligible page by the first-party
   /assets/monetag-loader.js (owner decision 2026-10-06, zones in
   site.config.json), plus the Adsterra units loaded by /assets/adsterra-loader.js.
   Production's CSP is `script-src 'self' https:` so these load in production.
   They are intercepted here: the gate must not depend on a third-party network
   being reachable, fast, or serving the same creative twice. Whether they load,
   when, and for whom is asserted by scripts/test-ad-consent.js.

   Google AdSense was added when site.config.json -> adsense.enabled was flipped
   to true with an owner-supplied ca-pub id (3fec0e6247): that injects the
   pagead2.googlesyndication.com loader into <head> on every page, so all 1,527
   render cases failed "unexpected scripts" + "third-party resource", and the
   AdSense iframe to www.google.com tripped the report-only frame-ancestors CSP
   on 11 routes. Fulfilling the loader with an empty body stops adsbygoogle from
   ever running, which removes the iframe and the CSP reports too - www.google.com
   is deliberately NOT listed here, so a genuine google.com leak would still
   fail the gate. googleadservices/doubleclick are AdSense's companion origins.
   Ad UNITS are still unwired (_ads_slot has no call sites), so this intercepts
   the verification loader only. */
const AD_HOSTS=/(?:profitableratecpmnetwork|highrevenueformat|monetag|highperformanceformat|n6wxm|nap5k|propellerads|googlesyndication|googleadservices|doubleclick|googletagmanager|google-analytics|fundingchoicesmessages)\./i;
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

function freePort(){return new Promise((resolve,reject)=>{const s=net.createServer();s.listen(0,"127.0.0.1",()=>{const p=s.address().port;s.close(()=>resolve(p))});s.on("error",reject)})}
async function ready(url){for(let i=0;i<80;i++){try{if((await fetch(url)).ok)return}catch{}await new Promise(r=>setTimeout(r,100))}throw new Error("server did not start")}
/* 2026-09-27: the per-viewport route sweep used to be one serial page doing
   every route with waitUntil:"networkidle" (1,533 sequential loads, ~15 min).
   Same routes, same assertions, same per-case error collection - now spread
   across N concurrent pages per viewport context pulling from a shared queue.
   Concurrency is bounded (default 6) so the local static server is never the
   bottleneck and a failure burst stays readable. Override with
   BROWSER_GATE_CONCURRENCY; set it to 1 for the historical serial behavior. */
const CONCURRENCY=Math.max(1,parseInt(process.env.BROWSER_GATE_CONCURRENCY||"4",10)||4);
const T0=Date.now();
(async()=>{const port=await freePort(),base=`http://127.0.0.1:${port}`;const child=spawn(process.execPath,["server/server.js"],{cwd:ROOT,env:{...process.env,PORT:String(port),HOST:"127.0.0.1"},stdio:"ignore"});let browser;
try{await ready(base+"/healthz");browser=await chromium.launch({headless:true});
 const viewports=[{name:"mobile",width:390,height:844},{name:"tablet",width:768,height:1024},{name:"desktop",width:1440,height:1000}];let rendered=0;
 for(const vp of viewports){const context=await browser.newContext({viewport:{width:vp.width,height:vp.height},serviceWorkers:"block"});await context.route(AD_HOSTS,adFulfill);
  let cursor=0;
  const worker=async()=>{const page=await context.newPage();let routeErrors=[];page.on("console",m=>{if(m.type()==="error"&&!AD_HOSTS.test(m.text()))routeErrors.push(`console: ${m.text()}`)});page.on("pageerror",e=>{if(!AD_HOSTS.test(e.message))routeErrors.push(`page: ${e.message}`)});page.on("requestfailed",r=>{if(!AD_HOSTS.test(r.url()))routeErrors.push(`request: ${r.url()} ${r.failure()?.errorText||"failed"}`)});
   while(true){const i=cursor++;if(i>=routes.length)break;const route=routes[i];routeErrors=[];const label=`${vp.name} ${route}`;try{const loadOnce=async()=>{const response=await page.goto(base+route,{waitUntil:"networkidle",timeout:30000});const status=response&&response.status();await page.evaluate(()=>{for(const i of document.images)if(i.loading==="lazy")i.loading="eager"}).catch(()=>0);await page.evaluate(()=>Promise.race([Promise.all([...document.images].map(i=>i.complete?0:new Promise(r=>{i.addEventListener("load",r,{once:true});i.addEventListener("error",r,{once:true})}))),new Promise(r=>setTimeout(r,4000))])).catch(()=>0);const x=await page.evaluate(()=>{const css=e=>e?getComputedStyle(e):null,top=document.querySelector('.main-nav,.topnav'),bottom=document.querySelector('.bottom-nav,.mobile-nav'),main=document.querySelector('main#main'),imgs=[...document.images];return{title:document.title.trim(),h1:document.querySelectorAll('h1').length,main:!!main,skip:!!document.querySelector('.skip-link[href="#main"]'),text:(main?.innerText||'').trim().length,scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth,topDisplay:css(top)?.display||'none',topLinks:top?[...top.querySelectorAll('.has-mega > a')].map(a=>a.textContent.trim()):[],topCurrent:!!top?.querySelector('[aria-current="page"]'),bottomDisplay:css(bottom)?.display||'none',bottomLinks:bottom?[...bottom.querySelectorAll(':scope > a')].length:0,bottomCurrent:!!bottom?.querySelector('[aria-current="page"]'),bottomHeight:bottom?.getBoundingClientRect().height||0,paddingBottom:parseFloat(css(document.body)?.paddingBottom||'0'),styles:[...document.querySelectorAll('link[rel="stylesheet"]')].map(e=>e.href),scripts:[...document.querySelectorAll('script[src]')].map(e=>e.src),badImages:imgs.filter(i=>!i.complete||i.naturalWidth===0).map(i=>i.currentSrc||i.src),externalResources:performance.getEntriesByType('resource').map(e=>e.name).filter(u=>{try{return new URL(u).origin!==location.origin}catch{return false}})}});return{status,x}};let status,x;try{({status,x}=await loadOnce())}catch{({status,x}=await loadOnce());recovered++;recoveredRoutes.push(label)}if(!x.title||!x.h1||!x.text){const again=await loadOnce();if(again.x.title||again.x.h1||again.x.text){status=again.status;x=again.x;recovered++;recoveredRoutes.push(label)}}check(status===200,`${label}: HTTP ${status}`);
   check(x.title.length>=12,`${label}: short title`);check(x.h1===1,`${label}: H1 count ${x.h1}`);check(x.main&&x.skip,`${label}: main/skip landmark missing`);check(x.text>=120,`${label}: thin rendered body (${x.text})`);check(x.scroll<=x.client+2,`${label}: horizontal overflow ${x.scroll}>${x.client}`);check(route.startsWith("/play/")?x.styles.some(s=>/\/assets\/play\.css/.test(s)):x.styles.some(s=>/\/assets\/(?:bryme-v2|content-v2)\.css/.test(s)),`${label}: stylesheet missing`);check(x.scripts.every(s=>/\/assets\//.test(s)||AD_HOSTS.test(s)),`${label}: unexpected scripts ${x.scripts.filter(s=>!AD_HOSTS.test(s)).join(', ')}`);const badImgs=x.badImages.filter(u=>!AD_HOSTS.test(u));check(badImgs.length===0,`${label}: broken images ${badImgs.join(', ')}`);const thirdParty=x.externalResources.filter(u=>!AD_HOSTS.test(u));check(thirdParty.length===0,`${label}: third-party resource ${thirdParty[0]||''}`);
   if(route.startsWith("/play/")){
   // The games ship their own shell: a brand masthead, a HUD, and the play
   // surface. They deliberately carry no site-wide navigation - a bottom bar
   // across a letter wheel is a mistap waiting to happen - so the desk's
   // nav assertions do not apply. These are the guarantees that do.
   check(x.skip,`${label}: skip link missing`);
   check(x.scroll<=x.client+2,`${label}: horizontal overflow ${x.scroll}>${x.client}`);
   if(routeErrors.length)failures.push(`${label}: ${routeErrors[0]}`);
   rendered++;continue;
  }
  const noCurrent=[`/writers/`,`/writers/catalogue/`,`/writers/about/`,`/writers/author/ibrahim-sodiq/`,`/writers/editorial-policy/`,`/writers/corrections/`,`/writers/privacy/`,`/writers/terms/`,`/writers/disclaimer/`,`/writers/copyright/`,`/writers/contact/`,`/writers/tested/`,`/writers/disclosure/`,`/writers/newsletter/`,`/writers/studio/`];if(vp.name==="mobile"){check(x.bottomDisplay!=="none",`${label}: bottom navigation hidden`);check(x.bottomLinks===4,`${label}: bottom navigation has ${x.bottomLinks} links`);check(route==="/writers/"||noCurrent.includes(route)||x.bottomCurrent,`${label}: no current bottom-navigation item`);check(x.bottomHeight>=50,`${label}: bottom navigation too short (${x.bottomHeight})`);check(x.paddingBottom>=70,`${label}: insufficient bottom clearance (${x.paddingBottom})`)}else if(vp.name==="desktop"){check(x.bottomDisplay==="none",`${label}: bottom navigation visible on desktop`);check(x.topDisplay!=="none",`${label}: desktop navigation hidden`);check(x.topLinks.join("|")==="Learn to write|Get paid|Tools|Essays|Catalogue|About BRYME",`${label}: desktop navigation is ${x.topLinks.join('|')}`);check(route==="/writers/"||noCurrent.includes(route)||x.topCurrent,`${label}: no current desktop-navigation item`)};
   if(routeErrors.length)failures.push(`${label}: ${routeErrors[0]}`);rendered++}catch(e){failures.push(`${label}: ${e.name}: ${e.message}`)}
  }await page.close()};
  await Promise.all(Array.from({length:Math.min(CONCURRENCY,routes.length)},worker));
 await context.close()}
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});const page=await context.newPage();/* Live properties render 200. Retired media families, unknown paths and the
    retired media answer 404 with the noindex 404 page (the unprefixed legacy
    roots moved to stub assertions below on 2026-09-16): the
    published artifact has no 410.html, so nothing answers 410 -- which matches
    production, where /movie/the-invite/ returns 404. /sports/ and /entertainment/
    were asserted as 410 here until 2026-09-15; both are live properties serving
    200 (111 and 806 sitemap URLs). domcontentloaded, not networkidle, so the
    YouTube thumbnails on /entertainment/ cannot stall the probe. */
   for(const route of ["/","/writers/","/about/","/privacy/"]){const r=await page.goto(base+route,{waitUntil:"domcontentloaded"});check(r.status()===200,`${route}: browser HTTP ${r.status()}`)}
   for(const route of ["/movie/example/","/anime/","/not-a-page/","/sports/","/entertainment/","/tech/","/fitness/","/home/","/money/","/event-calendar/"]){const r=await page.goto(base+route,{waitUntil:"domcontentloaded"});check(r.status()===404,`${route}: browser HTTP ${r.status()}`);const t404=(await page.textContent("body"))||"";check(/404/.test(t404)&&/(?:does not exist|never existed|page not found)/i.test(t404),`${route}: 404 explanation missing`)}
   /* Unprefixed legacy roots: the redirect is the rule, not a file. Deploy A put
      the 113-rule table on the service and verified it on the host; Deploy B
      stopped shipping the file-level meta-refresh stubs, because a published file
      outranks a rule and the stubs were shadowing the redirects. The local server
      replays only _redirects, so it answers 404 here -- that is the artifact truth
      this gate can see offline. What must still hold, and what this asserts: no
      stub is regenerated, render.yaml still carries the 301 to the twin, and the
      twin is a real page a browser can load. */
   const yamlRules=[...fs.readFileSync(path.join(ROOT,"render.yaml"),"utf8").matchAll(/\{\s*type:\s*redirect,\s*source:\s*(\S+?),\s*destination:\s*(\S+?)\s*\}/g)].map(m=>({src:m[1],dst:m[2]}));
   const ruleFor=u=>{for(const r of yamlRules){if(r.src.endsWith("*")){if(u.startsWith(r.src.slice(0,-1)))return r.dst.endsWith("*")?r.dst.slice(0,-1)+u.slice(r.src.length-1):r.dst}else if(r.src===u||r.src===u.replace(/\/$/,""))return r.dst}return null};
   for(const [route,twin] of [["/writing/","/writers/writing/"],["/guides/","/writers/guides/"],["/tools/","/writers/tools/"],["/today/","/writers/today/"]]){
     const stub=path.join(ROOT,"public",route.replace(/^\//,""),"index.html");
     check(!fs.existsSync(stub),`legacy ${route}: a stub file is back in public/ -- a file outranks the rule`);
     check(ruleFor(route)===twin,`legacy ${route}: render.yaml carries no 301 to ${twin} (got ${ruleFor(route)})`);
     const sr=await page.request.get(base+twin);check(sr.status()===200,`legacy ${route}: twin ${twin} answers ${sr.status()}`);
   }
   await context.close();
 console.log(JSON.stringify({ok:failures.length===0,routes:routes.length,viewports:viewports.map(v=>`${v.width}x${v.height}`),renderedCases:rendered,concurrency:CONCURRENCY,emptyRenderRetries:recovered,recoveredRoutes,elapsedSec:Math.round((Date.now()-T0)/1000),failures:failures.slice(0,5000)},null,2));if(failures.length)process.exitCode=1;
}catch(e){console.error(e.stack||e);process.exitCode=1}finally{if(browser)await browser.close();child.kill("SIGTERM")}})();
