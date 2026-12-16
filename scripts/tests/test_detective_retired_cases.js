/* Retire two case pages while preserving all existing player save keys. */
const {chromium}=require('playwright'),assert=require('assert');
const base=process.env.BRYME_TEST_URL||'http://127.0.0.1:8896';
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
const ctx=await browser.newContext({viewport:{width:390,height:844}}),p=await ctx.newPage(),keys=['bryme-detective-case-002-v1','bryme-detective-case-003-v1','bryme-detective-case-002-completed-v1','bryme-detective-case-003-completed-v1'],values=['saved-lagos','saved-broadcast','1','1'];await p.addInitScript(({keys,values})=>{keys.forEach((k,i)=>localStorage.setItem(k,values[i]));},{keys,values});
await p.goto(base+'/play/detective/map/');assert.equal(await p.locator('.cm-card').count(),2);assert((await p.locator('body').innerText()).includes('Blackwood'));assert((await p.locator('body').innerText()).includes('The Woman Who Called After She Died'));assert(!(await p.locator('body').innerText()).includes('The Lagos Star'));assert(!(await p.locator('body').innerText()).includes('The Broadcast Switch'));
for(const n of ['002','003']){await p.goto(base+'/play/detective/case-'+n+'/');assert((await p.locator('body').innerText()).includes('This case has been retired'));assert.equal(await p.locator('meta[name="robots"]').getAttribute('content'),'noindex,follow');assert.equal(await p.locator('a[href="/play/detective/map/"]').count(),1);assert.equal(await p.locator('#aurelia-root').count(),0);for(let i=0;i<keys.length;i++)assert.equal(await p.evaluate(k=>localStorage.getItem(k),keys[i]),values[i]);}
console.log('PASS retired case pages and map hide removed cases without deleting saves or milestones');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
