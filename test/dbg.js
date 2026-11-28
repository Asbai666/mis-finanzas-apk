const {chromium}=require('playwright');(async()=>{const b=await chromium.launch(); const p=await b.newPage();
 await p.goto('file:///home/claude/mis-finanzas-apk/app/src/main/assets/index.html'); await p.waitForTimeout(300);
 console.log(await p.evaluate(()=>{localStorage.clear(); return 1}));
 await b.close();})();
