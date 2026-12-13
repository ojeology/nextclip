const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  for (const [label,url] of [['deployed','http://127.0.0.1:8904/play/detective/'],['dev','http://127.0.0.1:8899/play/detective/']]) {
    const p = await (await b.newContext({viewport:{width:390,height:844}})).newPage();
    await p.goto(url,{waitUntil:'networkidle'}); await p.waitForTimeout(1200);
    const r = await p.evaluate(()=>{
      const row=document.querySelector('.pl-sound');
      if(!row) return 'no .pl-sound';
      const cs=getComputedStyle(row);
      const kids=[...row.children].map(c=>{
        const s=getComputedStyle(c); const b=c.getBoundingClientRect();
        return {cls:String(c.className).split(' ')[0], disp:s.display, w:Math.round(b.width), flex:s.flex};
      });
      return {disp:cs.display, wrap:cs.flexWrap, gap:cs.gap, w:Math.round(row.getBoundingClientRect().width), kids};
    });
    console.log(label, JSON.stringify(r,null,1).slice(0,520));
    await p.close();
  }
  await b.close();
})();
