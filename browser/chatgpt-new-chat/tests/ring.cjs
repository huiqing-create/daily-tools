'use strict';
const {chromium}=require('playwright');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
 try {
   const page=await browser.newPage();
   await page.goto(pathToFileURL(path.join(__dirname,'preview.html')).href);
   const result=await page.evaluate(fs.readFileSync(path.join(__dirname,'verify-browser.js'),'utf8').replace('.then(console.log);',';'));
   if(!result.ok) throw new Error(result.reason);
   console.log('Edge 浅色、深色、折叠、展开与用量切换通过 '+result.pass+' 项。');
 }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
