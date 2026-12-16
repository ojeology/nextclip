/* Observational live baseline; no consent choices, ad clicks, or state changes. */
const {chromium}=require('playwright'); const fs=require('fs');
(async()=>{let b=await chromium.launch({headless:true}),out=[];
for(const [name,url,width,height] of [['home-mobile','https://thebryme.com/',390,844],['listing-desktop','https://thebryme.com/writers/writing/the-republic/',1365,900],['london-mobile','https://thebryme.com/play/detective/london/',390,844],['legacy-mobile','https://thebryme.com/play/detective/legacy/',390,844]]){
 let c=await b.newContext({viewport:{width,height}}),p=await c.newPage(),hosts=new Set(),errors=[];
 p.on('request',r=>{try{let u=new URL(r.url());if(u.hostname!=='thebryme.com')hosts.add(u.hostname)}catch{}}); p.on('pageerror',e=>errors.push(e.message.slice(0,180)));
 try{let r=await p.goto(url,{waitUntil:'domcontentloaded',timeout:35000});await p.waitForTimeout(3500);let facts=await p.evaluate(()=>({title:document.title,h1:document.querySelector('h1')?.innerText||'',overflow:document.documentElement.scrollWidth>innerWidth+2,adContainers:document.querySelectorAll('.adband, [data-adband], [data-ad-src]').length,bodyText:document.body.innerText.slice(0,300)}));out.push({name,status:r.status(),finalUrl:p.url(),viewport:{width,height},thirdPartyHosts:[...hosts].sort(),errors,...facts})}catch(e){out.push({name,error:e.message.slice(0,200)})}await c.close();}
await b.close();fs.writeFileSync('reports/adsense-readiness/BROWSER-SAMPLE.json',JSON.stringify(out,null,2));console.log(JSON.stringify(out,null,2));})();
