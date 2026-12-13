const { chromium } = require('playwright');
(async()=>{
  const b=await chromium.launch();
  const p=await (await b.newContext({viewport:{width:1280,height:900}})).newPage();
  await p.goto('http://127.0.0.1:8899/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(1000);
  console.log(await p.evaluate(()=>{
    const out=[];
    let n=document.getElementById('dt-root');
    while(n && n!==document.documentElement){
      const cs=getComputedStyle(n);
      out.push({sel:n.id?('#'+n.id):(n.tagName+'.'+String(n.className).split(' ')[0]),
        w:Math.round(n.getBoundingClientRect().width),
        maxW:cs.maxWidth, pad:cs.padding, mar:cs.margin});
      n=n.parentElement;
    }
    return out;
  }));
  await b.close();
})();
