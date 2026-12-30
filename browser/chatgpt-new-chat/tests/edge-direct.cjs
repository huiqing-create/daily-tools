
'use strict';
// 仅隔离 Edge，专用空白配置。禁外网、禁止真实宿主，用临时引导脚本和合成数据测试。
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
const {setTimeout:pause}=require('node:timers/promises');
const src=path.resolve(process.argv[2]||path.join(__dirname,'../extension'));
const exe=process.env.EDGE_BINARY||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const HOME='https://platform.openai.com/home', CHAT='https://chatgpt.com/', DEEP='https://chat.deepseek.com/';
const panel=amount=>'<section data-summary-tile="credits"><div><div data-compact-tile-title>Credit remaining</div><div>'+
  amount+'</div><div>Add credits</div></div></section>';
const home='<aside data-variant="sidebar"><button aria-label="测试组织" aria-haspopup="menu">测试组织</button></aside>'+
  '<div data-summary-tile="other"><div data-compact-tile-title>Credit remaining</div><div>US$888.00</div></div>'+
  '<section hidden>'+panel('US$777.00')+'</section>'+panel('US$42.35');
const chat='<nav><button id="new">新聊天</button></nav><div id="app-shell-sidebar" style="width:341px">'+
  '<div style="display:flex;align-items:center;gap:8px"><div style="flex:auto">示例账户</div><div>'+
  '<button aria-label="用量" aria-description="每周用量：剩余 73%" data-transition-phase="idle">'+
  '<svg width="28" height="28" data-no-autosize viewBox="0 0 28 28"><g transform="translate(8 8)"></g></svg></button></div></div></div>';
// 关闭式影子 DOM 的可见文本用等效字形逐像素核验，不修改原生按钮或测试扩展源码。
async function checkChip(page,expected) {
  const chip=page.locator('[data-ncn-balance=wide]:not(#expected-text)');
  await chip.waitFor();
  const before=await chip.screenshot();
  await chip.evaluate((host,text)=>{
    const overlay=host.cloneNode(false);
    overlay.id='expected-text';
    const rect=host.getBoundingClientRect();

    Object.assign(overlay.style,{position:'absolute',top:rect.y+'px',left:rect.x+'px',width:rect.width+'px',height:rect.height+'px'});
    const inner=document.createElement('span');
    inner.textContent=text;
    overlay.appendChild(inner);
    host.closest('#app-shell-sidebar').appendChild(overlay);
    host.style.opacity='0';
  },expected);
  try {
    const after=await chip.screenshot();

    assert(before.equals(after),'侧栏可见金额与预期有差异 '+expected);
  } finally {
    await chip.evaluate(host=>{host.style.removeProperty('opacity');document.getElementById('expected-text').remove()});
  }
}

async function until(check,step,ms=6000) {
  const end=Date.now()+ms;
  do {if(await check()) return;await pause(75);} while(Date.now()<end);
  throw Error('等待超时 '+step);
}
function fixture(ext) {
  fs.cpSync(src,ext,{recursive:true});
  const file=path.join(ext,'manifest.json');
  const manifest=JSON.parse(fs.readFileSync(file,'utf8'));
  assert.equal(manifest.version,'3.4.2');
  assert.equal(manifest.background.service_worker,'background.js');
  delete manifest.key;
  assert.deepEqual(manifest.permissions.slice().sort(),['alarms','storage']);
  manifest.background.service_worker='offline-direct.js';
  fs.writeFileSync(file,JSON.stringify(manifest),'utf8');
  fs.writeFileSync(path.join(ext,'offline-direct.js'),String.raw`
    'use strict';
    if(chrome.runtime.getManifest().permissions.includes('nativeMessaging')) throw Error('已禁止连接宿主');
    self.fixture={calls:[],events:[],invalid:0,status:200,hold:0,native:0,organization:'example-team'};
    chrome.tabs.onCreated.addListener(()=>fixture.events.push('创建'));
    chrome.tabs.onRemoved.addListener(()=>fixture.events.push('移除'));
    chrome.tabs.onUpdated.addListener((id,d)=>{if(d.url||d.status==='loading')fixture.events.push('导航');});
    chrome.runtime.connectNative=()=>{fixture.native++;throw Error('禁止调用本机模式')};
    self.fetch=async (url,opt)=>{
      const f=fixture,h=new Headers(opt.headers);
      f.calls.push(Date.now());
      if(url!=='https://api.openai.com/v1/dashboard/billing/credit_grants'||opt.method!=='GET'||
         h.get('Authorization')!=='Bearer sess-'+'z'.repeat(32)||h.get('OpenAI-Organization')!=='org-'+'q'.repeat(22)||
         opt.credentials!=='omit'||opt.redirect!=='error'||opt.referrerPolicy!=='no-referrer'||opt.cache!=='no-store'||
         !opt.signal||[...h].length!==3) {f.invalid++;throw Error('测试拒绝此请求');}
      if(f.hold)await new Promise(done=>setTimeout(done,f.hold));
      return new Response(JSON.stringify({object:'credit_summary',total_available:f.calls.length===1?42.3456789:(4200+f.calls.length)/100,total_granted:70,total_used:27.6543211,total_paid_available:0,grants:{object:'list',data:[{grant_amount:50,used_amount:7.6543211},{grant_amount:20,used_amount:20}]}}),
        {status:f.status,headers:{'content-type':'application/json','retry-after':'45','openai-organization':f.organization}});
    };
    importScripts('background.js');
  `,'utf8');
}
async function test(ext){
  const report=path.join(path.dirname(ext),'qa');
  const ctx=await chromium.launchPersistentContext('',{executablePath:exe,headless:true,timeout:20000,
    viewport:{width:1024,height:850},args:['--disable-extensions-except='+ext,'--load-extension='+ext,
    '--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking','--lang=zh-CN']});
  try {
    ctx.setDefaultTimeout(6500);
    let network=0;
    await ctx.route(/^https?:/,async r=>{
      const url=r.request().url();
      const page=url===HOME?home:url===CHAT?chat:url===DEEP?'<nav><button id="new">开启新对话</button></nav>':'';
      if(!page){network++;return r.abort();}
      return r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:'<!DOCTYPE html><html><body>'+page+'</body></html>'});
    });
    const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:9000});
    const main=await ctx.newPage();
    await main.goto(HOME);
    assert.match(await main.innerText('body'),/42\.35/);
    const popup=await ctx.newPage();
    await popup.goto(new URL('popup.html',sw.url()).href);
    const [settings]=await Promise.all([ctx.waitForEvent('page'),popup.click('#setup')]);
    await settings.waitForURL(new URL('settings.html',sw.url()).href);
    await settings.waitForSelector('#token:enabled');
    const text=id=>settings.locator('#'+id).textContent();
    const status=()=>text('status');
    const meta=()=>sw.evaluate(async()=>{
      const {vault,...other}=await chrome.storage.session.get(null);
      const local=await chrome.storage.local.get(null);
      const safe=JSON.stringify({other,local});
      return {vault:!!vault,leak:safe.includes('z'.repeat(32))||safe.includes('q'.repeat(22)),
        mode:other.state?.mode,error:other.state?.error,next:other.state?.next,
        cents:other.state?.direct?.cents,stored:local.mode,badge:await chrome.action.getBadgeText({}),...self.fixture};
    });
    assert.equal(await status(),'未配置会话');
    for(const id of ['token','org'])assert.equal(await settings.getAttribute('#'+id,'type'),'password');
    assert.equal((await meta()).calls.length,0);
    assert.equal(await text('amount'),'—');
    assert.equal(await settings.locator('#direct,#native,#setup').count(),0);
    await main.goto(CHAT);
    await until(async()=>await popup.textContent('#quota')==='73%','ChatGPT 每周用量');
    fs.mkdirSync(report,{recursive:true});
    await settings.screenshot({path:path.join(report,'配置页.png'),fullPage:true});
    async function submit(value='Bearer sess-'+'z'.repeat(32)){
      await settings.fill('#token',value);await settings.fill('#org','org-'+'q'.repeat(22));
      await settings.click('#save');
    }
    await submit('curl invalid');
    await until(async()=>!!await text('feedback'),'格式错误提示');
    assert.equal((await meta()).calls.length,0);
    console.log('隔离 Edge '+ctx.browser().version()+' 进入配置页，拒绝错误输入，未配置时没有请求。');
    await submit();
    await until(async()=>await status()==='官网接口已连接','首次直读');
    assert.match(await text('amount'),/42\.35/);
    assert.equal(await settings.inputValue('#token'),'');
    assert.equal(await settings.inputValue('#org'),'');
    await until(async()=>/42\.35/.test(await popup.textContent('#amount')),'同步弹窗');
    assert(await popup.isHidden('#comparison'));assert(await popup.isHidden('#costs'));
    const a=await meta();
    assert(a.vault&&!a.leak&&a.stored===undefined&&a.invalid===0&&a.native===0);
    assert.match(a.badge,/^42$/);
    await main.locator('[data-ncn-tone=normal]').waitFor();
    await checkChip(main,'$42.35');
    await settings.screenshot({path:path.join(report,'模拟直读.png'),fullPage:true});
    await popup.locator('body').screenshot({path:path.join(report,'模拟弹窗.png')});
    console.log('首次直读、金额来源、角标、弹窗、清空输入框及凭证仅在会话区检查通过。');
    await popup.locator('#enabled').check();
    await popup.locator('#threshold').fill('45.00');
    await popup.locator('#save').click();
    await main.locator('[data-ncn-balance][data-ncn-tone=low]').waitFor();
    console.log('未保存会话时忽略网页金额，直读 42.3456789 显示 42.35，角标 42，侧栏金额、73% 周用量和低余额提醒通过。');
    await sw.evaluate(()=>{self.fixture.events=[]});
    const pages=ctx.pages(),events=[];
    ctx.on('page',()=>events.push('新增'));
    for(const p of pages){p.on('framenavigated',()=>events.push('导航'));p.on('close',()=>events.push('关闭'));}
    await until(async()=>(await meta()).cents===4204,'连续三轮自动刷新',38000);
    const b=await meta(), gaps=b.calls.slice(1).map((n,i)=>n-b.calls[i]);
    assert.equal(gaps.length,3);
    assert(gaps.every(g=>g>=9800&&g<12000));
    assert.equal(b.invalid+b.native+network,0);
    assert.deepEqual(b.events,[]);assert.deepEqual(events,[]);assert.equal(ctx.pages().length,pages.length);
    await until(async()=>/42\.04/.test(await popup.textContent('#amount')),'刷新后同步弹窗');
    console.log('连续静默刷新通过，间隔 '+gaps.join('、')+' 毫秒。新增/关闭/导航 0，访问真实网络或本机宿主 0。');
    await sw.evaluate(()=>{self.fixture.status=401;});
    await until(async()=>await status()==='会话已过期','401 停止轮询',13000);
    const c=await meta();
    assert(!c.vault&&!c.leak&&!c.next&&c.error==='expiredSession'&&c.cents===undefined);
    assert.equal(await text('amount'),'—');
    await sw.evaluate(()=>{self.fixture.status=200;self.fixture.hold=1050;});
    await submit('sess-'+'z'.repeat(32));
    await settings.waitForSelector('#clear:enabled');
    await settings.click('#clear');
    await pause(1450);
    const d=await meta();
    assert(!d.vault&&!d.next&&d.cents===undefined&&d.error==='session'&&d.calls.length===6);
    await sw.evaluate(()=>{self.fixture.organization='org-'+'m'.repeat(24);self.fixture.hold=0;});
    await submit();
    await until(async()=>(await meta()).error==='organization','响应中明确存在其他组织 ID 时拒绝');
    await until(async()=>/组织 ID/.test(await text('hint')),'显示真实组织冲突提示');
    const mismatch=await meta();
    assert(!mismatch.vault&&!mismatch.next&&!mismatch.cents&&!mismatch.leak);
    assert.equal(await text('amount'),'—');
    console.log('HTTP 200 + 组织别名可读取余额，明确组织 ID 冲突仍拒绝并停止。');
    await sw.evaluate(()=>{self.fixture.status=429;self.fixture.organization='example-team';});
    await submit();
    await until(async()=>(await meta()).error==='limited','限流');
    const e=await meta();
    assert(e.next-Date.now()>40500);
    await settings.click('#clear');await submit();
    await pause(400);
    const f=await meta();
    assert(f.error==='limited'&&f.calls.length===8&&f.next===e.next&&!f.leak&&!f.invalid&&!f.native);
    await settings.click('#clear');
    const rig=()=>sw.evaluate(()=>self.fixture);
    for(const url of [CHAT,DEEP]) {
      await main.goto(url);
      if(url===DEEP)assert.equal(await main.locator('[data-ncn-balance]').count(),0);
      for(const opts of [{button:'middle'},{modifiers:['Control']}]) {
        const tabs=()=>sw.evaluate(async()=> (await chrome.tabs.query({})).map(t=>[t.id,t.index,t.active]));
        const old=await tabs();
        const [next]=await Promise.all([ctx.waitForEvent('page'),main.locator('#new').click(opts)]);
        const added=(await tabs()).filter(t=>!old.some(s=>s[0]===t[0]));
        assert.equal(added.length,1);
        assert.equal(added[0][2],false);
        assert.equal(main.url(),url);
        if(!next.url().startsWith('chrome-error:') && next.url()!=='about:blank')assert.equal(next.url(),url);
        await next.close();
      }
    }

    assert.equal((await rig()).calls.length,8);
    console.log('双站中键、Ctrl 点击与 DeepSeek 隔离通过');
    console.log('401 自动清除、在途清除防止旧值回写、429 退避和重复提交防重试通过。');
  }finally{await ctx.close();}
}
(async()=>{
  const root=fs.realpathSync(os.tmpdir()),temp=fs.mkdtempSync(path.join(root,'ncn342-direct-'));
  try{const ext=path.join(temp,'extension');fixture(ext);await test(ext);}
  finally{if(path.dirname(fs.realpathSync(temp))===root&&path.basename(temp).startsWith('ncn342-direct-'))
    fs.rmSync(temp,{recursive:true,force:true});}
})().catch(e=>{console.error(e.message,e.stack?.split('\n').slice(1,4));process.exitCode=1});
