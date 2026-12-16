#!/usr/bin/env node
"use strict";
/* HTTP gate for the artifact that actually ships.
 *
 * Production is a Render static site publishing `public/` (render.yaml:
 * `type: static`, `staticPublishPath: public`), so server/server.js is pointed
 * at that directory and this gate exercises the published tree over real HTTP:
 * the routed URL scheme (the Writing publication under /writers/, the house
 * pages at the top level), the redirect stubs for every retired or pre-routing
 * URL, method semantics, containment of source files, and the security headers.
 *
 * A permanently red gate is worse than no gate, because it trains everyone to
 * ignore the build - so every assertion here is founded on what the artifact
 * actually serves, not on what an older architecture used to serve.
 */
const fs=require("fs"),path=require("path");
const {server}=require("../server/server.js");
const ROOT=path.resolve(__dirname,"..");
const PUBLISH=path.join(ROOT,"public");
const failures=[];const check=(x,m)=>{if(!x)failures.push(m)};
const get=(base,p,o={})=>fetch(/^https?:\/\//.test(p)?p:base+p,{redirect:"manual",...o});
const read=p=>fs.readFileSync(p,"utf8");

/* The published artifact must not carry source. Checked as files, independent of
   the server, because a leak here is a leak in what Render uploads. */
for(const leak of ["package.json","package-lock.json","scripts","content","server","ecosystem","node_modules",".git","reports","render.yaml"])
  check(!fs.existsSync(path.join(PUBLISH,leak)),`published artifact leaks source: public/${leak}`);
for(const need of ["index.html","404.html","robots.txt","sitemap.xml","favicon.ico","_redirects","assets"])
  check(fs.existsSync(path.join(PUBLISH,need)),`published artifact is missing ${need}`);
check(/noindex/i.test(read(path.join(PUBLISH,"404.html"))),"public/404.html lacks noindex");

/* Redirect rules, read from the published copy -- the same file the server
   loads. Each source must 301 to its declared destination AND that destination
   must resolve. Note what this file is NOT: it is not the site's redirect
   scheme. Render does not read `_redirects`; the 100+ rules that actually serve
   live traffic are in render.yaml and are verified on the host by
   audit/verify_redirects.py. This file is a two-rule local mirror so the
   dev/preview server can resolve those two nested paths. Section 5 below is the
   part that checks the *whole* retired surface against the artifact. */
const rules=[];
for(const line of read(path.join(PUBLISH,"_redirects")).split(/\r?\n/)){
  const clean=line.trim();if(!clean||clean.startsWith("#"))continue;
  const [from,to,status]=clean.split(/\s+/);
  if(status==="301"&&from&&to)rules.push([from,to]);
}
check(rules.length>0,"no 301 rules found in public/_redirects");

server.listen(0,"127.0.0.1",async()=>{const base=`http://127.0.0.1:${server.address().port}`;try{
 /* 1. The family hub. Root / is the hub, not the writers' homepage. */
 let r=await get(base,"/");check(r.status===200,`/ returned ${r.status}`);
 const hub=await r.text();
 check((hub.match(/<h1\b/gi)||[]).length===1,"hub homepage: expected exactly one H1");
 check(/THE BRYME/.test(hub),"hub homepage: family name missing");
 for(const h of ["content-security-policy","referrer-policy","permissions-policy","strict-transport-security","x-content-type-options","x-frame-options"])
   check(r.headers.has(h),`hub homepage: missing ${h} header`);

 /* 2. The writers' property homepage at its routed path. */
 r=await get(base,"/writers/");check(r.status===200,`/writers/ returned ${r.status}`);
 const w=await r.text();
 check((w.match(/<h1\b/gi)||[]).length===1,"/writers/: expected exactly one H1");
 check(w.includes('id="home-q"')||w.includes('id="tm-q"')||w.includes('id="tm-pal-q"'),"/writers/: search bar missing");
 check(w.includes("data-theme-toggle"),"/writers/: theme toggle missing");
 check(/<main\b/i.test(w),"/writers/: main landmark missing");
 check(/skip/i.test(w),"/writers/: skip link missing");

 /* 3. Redirect rules fire, and land somewhere real. */
 for(const [from,to] of rules){
   r=await get(base,from);
   check(r.status===301,`redirect ${from}: expected 301, got ${r.status}`);
   check(r.headers.get("location")===to,`redirect ${from}: location ${r.headers.get("location")}, expected ${to}`);
   const d=await get(base,to);
   check(d.status===200,`redirect ${from} -> ${to}: destination returned ${d.status}`);
   await d.arrayBuffer();
 }

 /* 4. Routed pages resolve. Writers' routes under /writers/, the five live
       properties at the top level, and shared assets. */
 for(const p of ["/writers/writing/","/writers/writing/afrolicious/","/writers/writing-opportunities/",
   "/writers/guides/","/writers/guides/how-to-write-a-pitch/","/writers/tested/","/writers/learn/",
   "/writers/learn/start-writing/","/writers/learn/start-writing/how-to-start-writing/",
   "/writers/learn/writing-basics/sentence-basics/","/writers/tools/","/writers/tools/word-counter/",
   "/writers/glossary/","/writers/templates/","/writers/checklists/","/writers/problems/","/writers/search/",
   "/writers/author/ibrahim-sodiq/","/writers/about/","/about/","/privacy/","/assets/bryme-v2.css","/assets/hub-tools.js",
   "/assets/theme.js","/favicon.ico","/robots.txt","/sitemap.xml","/writers/sitemap.xml",
   "/ads.txt","/llms.txt","/llms-full.txt"]){
   r=await get(base,p);check(r.status===200,`${p}: ${r.status}`);await r.arrayBuffer();
 }

 // These root-level discovery/advertising files must be text over both methods;
 // otherwise a Node-hosted deployment silently returns 404 despite a good build.
 for(const p of ["/ads.txt","/llms.txt","/llms-full.txt"]){
   r=await get(base,p,{method:"HEAD"});
   check(r.status===200,`${p}: HEAD ${r.status}`);
   check((r.headers.get("content-type")||"").startsWith("text/plain"),`${p}: wrong content type`);
 }

 /* 5. The retired URL surface must be ABSENT from the artifact, and every
       render.yaml rule must be matched by that absence.

       Policy change 2026-11-19 (round 8b). Until today this section asserted the
       opposite: that each legacy path answered 200 with a noindex, meta-refresh
       stub carrying a cross-canonical. Those stubs were introduced when the host
       appeared to ignore render.yaml; they were the defect, not the fix. A
       published file outranks a route on a static host, so a stub at a retired
       path replaced a real 301 with a 200 that passes no signal -- and the 683
       URLs never actually redirected. The rules fire (verified live 2026-11-19);
       the files were what stopped them.

       Two levels, because they prove different things:

         (a) ARTIFACT, by file: no file under public/ may carry a meta refresh.
             This is the invariant that was never checked, and it is the one that
             let a hand-written "moved" page keep a refresh target pointing at a
             different URL than its own canonical.

         (b) ARTIFACT, over real HTTP through server/server.js (the same server
             that serves the published tree): for every rule in render.yaml, the
             retired path must not answer 200. 404 is correct in the artifact --
             the file is gone. 301 is also accepted where the local server mirrors
             the rule from public/_redirects, but only if the Location matches the
             rule. What must never happen is 200: that means a file is back.

       A real 301 can only be observed on the host, so that assertion lives in
       audit/verify_redirects.py --all (server-side, after deploy). Do not
       reintroduce a stub to make anything in this file pass. */

 /* 5a. No meta-refresh file anywhere in the published tree. */
 const refreshFiles=[];
 (function walk(dir){
   for(const e of fs.readdirSync(dir,{withFileTypes:true})){
     const p=path.join(dir,e.name);
     if(e.isDirectory()){if(!e.name.startsWith("."))walk(p);continue}
     if(!e.name.endsWith(".html"))continue;
     const body=read(p);
     if(/http-equiv=["']refresh["']/i.test(body))refreshFiles.push(path.relative(PUBLISH,p));
   }
 })(PUBLISH);
 check(refreshFiles.length===0,`published artifact contains ${refreshFiles.length} meta-refresh file(s), first: ${refreshFiles.slice(0,5).join(", ")}`);

 /* 5b. Every render.yaml rule is matched by an absent file. Read the rules from
        the repo copy (render.yaml is not published), never from a hand list. */
 const yamlSrc=read(path.join(ROOT,"render.yaml"));
 const ruleSrcs=[...yamlSrc.matchAll(/source:\s*([^,\s]+)/g)].map(m=>m[1].trim());
 check(ruleSrcs.length>90,`expected the full rule set in render.yaml, parsed ${ruleSrcs.length}`);
 const ruleDest={};for(const m of yamlSrc.matchAll(/\{\s*type:\s*redirect,\s*source:\s*([^,]+?),\s*destination:\s*([^}]+?)\s*\}/g))ruleDest[m[1].trim()]=m[2].trim();
 const retiredProbe=[];
 for(const src of ruleSrcs){
   if(src.includes("*"))retiredProbe.push(src.replace(/\*$/,""));
   else retiredProbe.push(src);
 }
 for(const p of [...new Set(retiredProbe)]){
   r=await get(base,p);
   const dest=ruleDest[p]||ruleDest[p.replace(/\/$/,"")];
   if(r.status===301){
     check(!!dest&&r.headers.get("location")===dest,`retired ${p}: local 301 to ${r.headers.get("location")}, rule says ${dest||"(none)"}`);
   } else {
     check(r.status===404,`retired ${p}: expected 404 in the artifact (file removed), got ${r.status} -- a published file at a retired path defeats the rule`);
   }
   await r.arrayBuffer();
 }

 /* 5c. The legacy census. content/legacy-redirects.json is the committed record
       of the 684 URLs retired before the /writers/ cutover, and it is the thing
       this gate checks now. Requiring a non-empty purge manifest was wrong after
       Deploy B: build-writing-first.py no longer writes those pages, and
       build-routing.py rebuilds public/ from the routed tree, so a correct build
       has nothing for the purge to remove and an empty manifest is the expected
       result. A census entry must still be absent from the artifact and must
       still be covered by a rule that answers 301 to the recorded destination,
       which is what catches a rule being dropped or a page being regenerated. */
const censusPath=path.join(ROOT,"content","legacy-redirects.json");
check(fs.existsSync(censusPath),"content/legacy-redirects.json missing: the legacy census is a release artefact");
if(fs.existsSync(censusPath)){
  const census=(JSON.parse(read(censusPath)).redirects)||[];
  check(census.length>=684,`legacy census lists only ${census.length} URLs`);
  const rr=[...read(path.join(ROOT,"render.yaml")).matchAll(/\{\s*type:\s*redirect,\s*source:\s*(\S+?),\s*destination:\s*(\S+?)\s*\}/g)]
             .map(m=>({src:m[1],dst:m[2]}));
  const resolveRule=u=>{
    for(const r of rr){
      if(r.src.endsWith("*")){
        if(u.startsWith(r.src.slice(0,-1)))return r.dst.endsWith("*")?r.dst.slice(0,-1)+u.slice(r.src.length-1):r.dst;
      } else if(r.src===u||r.src===u.replace(/\/$/,""))return r.dst;
    }
    return null;
  };
  const noRule=[],wrongDest=[],stillThere=[];
  for(const e of census){
    const d=resolveRule(e.url);
    if(!d){noRule.push(e.url);continue}
    if(d!==e.destination)wrongDest.push(`${e.url} -> ${d}, census says ${e.destination}`);
    const f=path.join(ROOT,"public",e.url.replace(/^\//,""),"index.html");
    if(fs.existsSync(f))stillThere.push(e.url);
  }
  check(noRule.length===0,`${noRule.length} census URL(s) have no render.yaml rule, first: ${noRule.slice(0,5).join(", ")}`);
  check(wrongDest.length===0,`${wrongDest.length} census URL(s) resolve to the wrong destination, first: ${wrongDest.slice(0,3).join(" | ")}`);
  check(stillThere.length===0,`${stillThere.length} census URL(s) still have a page in public/, first: ${stillThere.slice(0,5).join(", ")}`);
  /* The purge manifest is now a secondary check: when the purge does remove
     something it must be rule-covered and gone, and it must never write a stub. */
  const manifestPath=path.join(ROOT,"reports","legacy-purge-manifest.json");
  check(fs.existsSync(manifestPath),"reports/legacy-purge-manifest.json missing: did purge-stale-publish.py run?");
  if(fs.existsSync(manifestPath)){
    const man=JSON.parse(read(manifestPath));
    check(man.stubsWritten===0,`purge manifest says ${man.stubsWritten} stubs were written`);
    const uncovered=(man.removed||[]).filter(u=>!resolveRule(u));
    check(uncovered.length===0,`${uncovered.length} purged path(s) have no render.yaml rule, first: ${uncovered.slice(0,5).join(", ")}`);
  }
}

/* 5d. None of them may appear in the sitemap. */
 const sitemap=read(path.join(PUBLISH,"sitemap.xml"));
 const legacyLeak=ruleSrcs.filter(src=>!src.includes("*")&&sitemap.includes(`<loc>https://thebryme.com${src.replace(/\/$/,"")}/</loc>`));
 check(legacyLeak.length===0,`sitemap lists ${legacyLeak.length} retired path(s), first: ${legacyLeak.slice(0,5).join(", ")}`);

 /* 6. Retired media families. There is no 410.html in the published artifact, so
       these answer 404 -- which is what production does (/movie/the-invite/
       returns 404 live). sports/ and entertainment/ are NOT in this list. */
 for(const p of ["/movie/the-invite/","/movies/","/anime/","/series/","/articles/","/genre/","/trailers/","/trending/","/sports/","/entertainment/","/tech/","/fitness/","/home/","/money/","/event-calendar/"]){
   r=await get(base,p);check(r.status===404,`retired media ${p} should be 404, got ${r.status}`);await r.arrayBuffer();
 }

 /* 7. Containment: nothing outside the public surface, and every 404 body is
       noindex so a stray crawl cannot put one in the index. */
 for(const p of ["/missing","/not-a-page/","/package.json","/scripts/build-focus-site.py","/server/server.js",
   "/content/jobs.json","/content/opportunities.json","/content/index-allowlist.routed.json",
   "/reports/site-inventory.csv","/.git/HEAD","/ecosystem/hub/index.html","/render.yaml","/../package.json"]){
   r=await get(base,p);
   check(r.status===404,`${p} should be 404, got ${r.status}`);
   check(/noindex/i.test(await r.text()),`${p}: 404 body lacks noindex`);
 }

 /* 8. Method and URL-shape semantics. */
 r=await get(base,"/writers/writing/",{method:"POST",body:"x"});
 check(r.status===405,`POST returned ${r.status}`);
 check((r.headers.get("allow")||"").includes("GET"),"405 Allow header missing GET");
 r=await get(base,"/writers/writing/",{method:"HEAD"});
 check(r.status===200,`HEAD returned ${r.status}`);
 check((await r.text())==="","HEAD returned a body");
 r=await get(base,"/writers/writing/index.html");
 check(r.status===308,`index.html should 308 to the directory, got ${r.status}`);
 check(r.headers.get("location")==="/writers/writing/",`index.html 308 location ${r.headers.get("location")}`);
 r=await get(base,"/writers/writing");
 check(r.status===308,`missing trailing slash should 308, got ${r.status}`);
 check(r.headers.get("location")==="/writers/writing/",`trailing-slash 308 location ${r.headers.get("location")}`);

 /* 9. Health endpoint used as the readiness probe by the browser gates. */
 r=await get(base,"/healthz");check(r.status===200,"health failed");
 const health=await r.json();check(health.service==="bryme-work","health service mismatch");
 }catch(e){failures.push(e.stack||String(e))}finally{server.close(()=>{
  if(failures.length){console.error(`FAIL (${failures.length})`);failures.forEach(x=>console.error("  - "+x));process.exitCode=1}
  else console.log(JSON.stringify({ok:true,redirectRules:rules.length,checks:"published artifact, routed routes, retired surface absent (files + HTTP + manifest + sitemap), containment, headers, HEAD/POST, health"},null,2));
 })}});
