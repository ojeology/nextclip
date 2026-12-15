/* A real browser retains recent question IDs across a reload, without touching
 * the case save. The test mounts the real mechanic with the real static bank. */
const {chromium}=require('playwright');const assert=require('assert');
const base=process.env.BRYME_TEST_URL||'http://127.0.0.1:8801';
(async()=>{const b=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 const c=await b.newContext({reducedMotion:'reduce'}),p=await c.newPage();
 await p.goto(base+'/play/detective/legacy/');await p.waitForFunction(()=>!!window.BRYMEClash);
 async function mount(){return p.evaluate(async()=>{const bank=await fetch('/assets/detective/data/general-vocab.json?v=3f4d3ac4ddf7').then(r=>r.json());let e=document.createElement('div');document.body.appendChild(e);window.BRYMEClash.mount(e,{bank});return window.BRYMEClash.recentHistory();});}
 const saveBefore=await p.evaluate(()=>localStorage.getItem('bryme-detective-case-001'));
 const first=await mount();assert.equal(first.length,10);await p.reload();await p.waitForFunction(()=>!!window.BRYMEClash);
 const second=await mount();assert.equal(second.length,20);assert.equal(new Set(second).size,20);assert.deepStrictEqual(second.slice(0,10),first);
 assert.equal(await p.evaluate(()=>localStorage.getItem('bryme-detective-case-001')),saveBefore);
 // Even if browser storage is denied, the panel must still render a question.
 const privatePanel=await p.evaluate(async()=>{const bank=await fetch('/assets/detective/data/general-vocab.json?v=3f4d3ac4ddf7').then(r=>r.json());let d=document.createElement('div');document.body.appendChild(d);const proto=Object.getPrototypeOf(localStorage),get=proto.getItem,set=proto.setItem;try{proto.getItem=function(){throw Error('denied')};proto.setItem=function(){throw Error('denied')};window.BRYMEClash.mount(d,{bank});return d.querySelectorAll('.dt-option').length;}finally{proto.getItem=get;proto.setItem=set;}});
 assert.equal(privatePanel,4);await c.close();console.log('PASS clash history across reload, isolated case save, and blocked-storage fallback');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
