'use strict';
// node tests/lifecycle.cjs [扩展目录]。只在 VM 中运行正式脚本，浏览器、请求和时间均模拟。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(process.argv[2] || path.join(__dirname, '../extension'));
const endpoint = 'https://api.openai.com/v1/dashboard/billing/credit_grants';
const input = {type:'balance:saveSession', token:'sess-' + 'offline-test'.repeat(2), org:'org-offline-demo'};
const id = 'offline-test';
const getURL = name => 'chrome-extension://' + id + '/' + name;
const popup = {id, url:getURL('popup.html')};
const settings = {id, url:getURL('settings.html'), origin:getURL('').slice(0,-1), frameId:0, tab:{id:4}};
const page = (n, origin, suffix='/') => ({
  id, origin, url:origin+suffix, frameId:0, tab:{id:n}, documentId:'doc'+n
});
const platform = page(7,'https://platform.openai.com','/home');
const chat = page(8,'https://chatgpt.com');
const second = page(9,'https://chatgpt.com','/c/other');
const normal = {id:1, type:'normal', incognito:false};
const idle = () => new Promise(resolve => setImmediate(resolve));
const requests = [], unexpected = [], published = [], side = [], badge = {};
const alarms = new Map(), timers = new Map(), missingDocs = new Set();
let now = Date.UTC(2030,0,1,6), sequence = 0, windows = [normal], chrome;

function event() {
  const listeners = [];
  return {addListener(fn){listeners.push(fn)}, fire(...args){listeners.forEach(fn=>fn(...args))}};
}
function storage() {
  const values = {};
  return {
    async setAccessLevel({accessLevel}) {
      if(accessLevel!=='TRUSTED_CONTEXTS') unexpected.push('存储被内容脚本访问');
    },
    async get(keys) {
      if(keys==null) return structuredClone(values);
      const fields = typeof keys==='string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
      const result = {};
      for(const key of fields) {
        if(Object.hasOwn(values,key)) result[key]=values[key];
        else if(Object.hasOwn(keys,key)) result[key]=keys[key];
      }
      return structuredClone(result);
    },
    async set(data){Object.assign(values,structuredClone(data))},
    async remove(keys){for(const key of [].concat(keys)) delete values[key]},
    async clear(){for(const key of Object.keys(values)) delete values[key]}
  };
}
const local = storage(), session = storage();
// 手动分离请求与响应，便于检查并发去重、取消、迟到响应和退避边界。
function mockFetch(url, options) {
  return new Promise((resolve,reject)=>{
    const {signal, method, headers} = options;
    requests.push({url, method, headers, signal, at:now, reject,
      respond(body, status=200, fields={}) {
        resolve(new Response(JSON.stringify(body), {status, headers:{'content-type':'application/json',...fields}}));
      }
    });
  });
}
const blocked = name => () => {unexpected.push(name); throw Error(name)};
function reboot() {
  timers.clear();
  chrome = {
    runtime:{id, getURL, onConnect:event(), onInstalled:event(), onStartup:event(), onMessage:event(),
      connectNative:blocked('connectNative'), sendNativeMessage:blocked('sendNativeMessage'),
      openOptionsPage:blocked('未经操作打开设置页'),
      async sendMessage(msg){published.push(structuredClone(msg))}},
    storage:{local,session},
    alarms:{onAlarm:event(), async create(name,opts){alarms.set(name,structuredClone(opts))},
      async get(name){return alarms.get(name)}, async clear(name){return alarms.delete(name)}},
    tabs:{onActivated:event(), onUpdated:event(), onRemoved:event(),
      create:blocked('创建标签页'), remove:blocked('关闭标签页'), reload:blocked('重载'), update:blocked('导航'),
      async sendMessage(tab,msg,opts) {
        if(msg.type==='balance:ping') return !missingDocs.has(opts.documentId);
        side.push(structuredClone({tab,msg,opts}));
      }},
    windows:{onCreated:event(), onRemoved:event(), onFocusChanged:event(),
      create:blocked('创建窗口'), async getAll(){return structuredClone(windows)}},
    action:{async setTitle({title}){badge.title=title}, async setBadgeText({text}){badge.text=text},
      async setBadgeBackgroundColor({color}){badge.color=color}}
  };
  const context = vm.createContext({
    chrome, URL, TextDecoder, AbortController, fetch:mockFetch,
    Date:class extends Date {constructor(...args){super(...(args.length?args:[now]))} static now(){return now}},
    setTimeout(fn,ms){const key=++sequence;timers.set(key,{fn,due:now+ms});return key},
    clearTimeout(key){timers.delete(key)},
    importScripts(...names){names.forEach(load)}
  });
  function load(filename) {
    vm.runInContext(fs.readFileSync(path.join(root,filename),'utf8'),context,{filename,timeout:1000});
  }
  load('background.js');
}
async function tick(ms) {
  const target = now+ms;
  for(let n=0;;n++) {
    const next = [...timers].filter(([,task])=>task.due<=target).sort((a,b)=>a[1].due-b[1].due)[0];
    if(!next) break;
    assert(n<200,'计时器陷入循环');
    now = Math.max(now,next[1].due);
    timers.delete(next[0]);
    next[1].fn();
    await idle();
  }
  now = target;
  await idle();
}
async function send(msg, sender=popup) {
  let result;
  chrome.runtime.onMessage.fire(msg,sender,reply=>{result=structuredClone(reply)});
  await idle();
  return result;
}
function connect(sender=settings,name='credit-save') {
  const port = {sender,name,onMessage:event(),onDisconnect:event(),closed:false,replies:[],
    disconnect(){this.closed=true;this.onDisconnect.fire()},
    postMessage(msg){this.replies.push(structuredClone(msg))}};
  chrome.runtime.onConnect.fire(port);
  return port;
}
const get = sender => send({type:'balance:get'},sender);
const manual = () => send({type:'balance:refresh'});
const alarm = () => chrome.alarms.onAlarm.fire({name:'balance:watch'});
const last = () => requests.at(-1);
async function credit(dollars=42.3456789) {
  last().respond({total_available:dollars, total_granted:555, total_used:111, grants:{data:[]}});
  await idle();
}
function checkView(view, cents) {
  assert.equal(view.mode,'direct');
  assert.equal(view.source,cents===null?'':'direct');
  assert.equal(view.cents,cents);
  for(const field of ['org','estimate','official','spentCents','grantCents','estimateCents','officialCents','deltaCents']) {
    assert(!Object.hasOwn(view,field),'旧字段不应出现在消息中 '+field);
  }
}
function checkSidebar(view) {
  const fields = ['mode','cents','source','at','busy','error','enabled','thresholdCents','next','stale'];
  assert(Object.keys(view).every(key=>fields.includes(key)),'侧栏收到无关字段');
}
async function passed(label) {
  assert.deepEqual(unexpected,[]);
  for(const req of requests) {
    assert.equal(req.url,endpoint);
    assert.equal(req.method,'GET');
    assert.equal(req.headers.Authorization,'Bearer '+input.token);
    assert.equal(req.headers['OpenAI-Organization'],input.org);
  }
  for(const item of side) checkSidebar(item.msg.state);
  const publicData = JSON.stringify([await local.get(),await get(),published,side,badge]);
  assert(!publicData.includes(input.token) && !publicData.includes(input.org),'公开消息或持久存储包含手填信息');
  console.log('通过 '+label);
}

async function main() {
  // 仅迁移样例按 3.4.0 旧格式写入，后续全部通过页面消息、端口和浏览器事件验收。
  for(const [mode,configured] of [[null,false],['native',false],['direct',false],['direct',true]]) {
    await session.clear();
    await local.clear();
    if(mode) {
      await local.set({mode,enabled:true,thresholdCents:4500});
      if(configured) await session.set({vault:{token:input.token,org:input.org}});
      await session.set({state:{mode,hasSession:configured,direct:configured?{cents:3650,at:now}:null,subscribers:{},
        official:{cents:7600,org:'旧组织',at:now},
        estimate:{cents:4500,org:'旧组织',at:now,start:now-1000,end:now+3600000},
        error:mode==='direct'&&!configured?'session':'',checks:2,lastCheck:now,next:0,failures:0}});
    }
    reboot();
    chrome.runtime.onInstalled.fire();
    chrome.runtime.onStartup.fire();
    await idle();
    assert.equal(alarms.get('balance:watch')?.periodInMinutes,1);
    checkView(await get(),null);
    assert.equal(badge.text,'设置');
    assert(!Object.hasOwn(await local.get(),'mode'));
    assert.equal(await send({type:'balance:sample',cents:1200,org:'旧组织'},platform),undefined);
    checkView(await manual(),null);
    await tick(60000);
    alarm();
    await idle();
    const view = await get();
    checkView(view,null);
    assert.equal(view.hasSession,false);
    if(mode) assert.equal(view.thresholdCents,4500);
    assert.equal(requests.length,0);
    assert(published.every(m=>m.state?.cents==null));
  }
  await passed('全新安装及旧版迁移均不发请求，不沿用旧会话、网页快照或估算');

  for(const sender of [platform,chat,popup,{...settings,id:'other'},{...settings,frameId:1},
      {...settings,tab:{id:4,incognito:true}},{...settings,url:settings.url+'.html'},
      {...settings,tab:undefined},page(10,'https://chatgpt.com.example.org','/settings.html')]) {
    assert(connect(sender).closed,'拒绝设置页以外的端口');
    assert.equal(await send(input,sender),undefined);
  }
  assert(connect(settings,'wrong').closed);
  for(const sender of [chat,platform,page(11,'https://chat.deepseek.com'),{...popup,id:'other'}]) {
    for(const type of ['refresh','settings','configure','clear','setup','mode']) {
      assert.equal(await send({type:'balance:'+type,enabled:true,thresholdCents:1,mode:'native'},sender),undefined);
    }
  }
  for(const sender of [platform,{...chat,frameId:1},{...chat,origin:'http://chatgpt.com'},
      {...chat,url:'https://chatgpt.com.example.org/'},{...chat,tab:{id:8,incognito:true}}]) {
    assert.equal(await get(sender),undefined);
  }
  assert.equal(await send(input,settings),undefined);
  assert.equal(await send({type:'balance:mode',mode:'native'},settings),undefined);
  assert.equal(await send({type:'balance:setup'},settings),undefined);
  const invalid = connect();
  invalid.onMessage.fire({...input,token:'无效'});
  invalid.onMessage.fire(input);
  await idle();
  assert.deepEqual(invalid.replies,[{invalid:true}]);
  assert.equal(requests.length,0);
  await passed('拒绝伪造网页、非设置端口、重复提交、旧版模式与本机配置命令');

  const port = connect();
  port.onMessage.fire(input);
  port.onMessage.fire(input);
  await idle();
  assert.equal(port.replies.length,1);
  assert.equal(port.replies[0].hasSession,true);
  assert(!JSON.stringify(port.replies).includes(input.token));
  assert.equal((await get()).busy,true);
  await Promise.all([manual(),manual(),manual()]);
  assert.equal(requests.length,1);
  await credit();
  const current = await get();
  checkView(current,4235);
  assert.equal(current.stale,false);
  assert.equal(badge.text,'42');
  for(const msg of [{cents:99,org:'旧组织'},{error:'login'}]) {
    assert.equal(await send({type:'balance:sample',...msg},platform),undefined);
    assert.deepEqual(await get(),current);
  }
  await passed('仅调用 credit_grants，并发只查一次，42.3456789 美元取 4235 分，旧消息无法篡改余额');

  const sidebar = await get(chat);
  checkView(sidebar,4235);
  checkSidebar(sidebar);
  const week = {period:'week',value:91}, five = {period:'five',value:0};
  await send({type:'balance:quota',quota:week},chat);
  await tick(10);
  await send({type:'balance:quota',quota:five},second);
  assert.deepEqual((await get()).quota,five);
  await tick(10);
  chrome.tabs.onActivated.fire({tabId:8});
  assert.deepEqual((await get()).quota,week);
  const reminder = thresholdCents=>send({type:'balance:settings',enabled:true,thresholdCents});
  await reminder(4235);
  assert.notEqual(badge.color,'#BA4126');
  await reminder(4236);
  assert.equal(badge.color,'#BA4126');
  assert.equal((await local.get()).thresholdCents,4236);
  assert(side.some(({tab,opts,msg})=>tab===8 && opts.documentId==='doc8' &&
    msg.type==='balance:update' && msg.state.cents===4235 && msg.state.enabled && msg.state.thresholdCents===4236));
  missingDocs.add('doc8');
  chrome.tabs.onUpdated.fire(8,{status:'complete'});
  assert.deepEqual((await get()).quota,five);
  chrome.tabs.onRemoved.fire(9);
  assert.equal((await get()).quota,null);
  const before = side.length;
  await passed('提醒阈值边界、侧栏最少字段、周和五小时用量、失效文档清理');

  const first = last().at;
  for(let round=1;round<=6;round++) {
    await tick(first+round*10000-now-1);
    assert.equal(requests.length,round);
    await tick(1);
    assert.equal(requests.length,round+1);
    assert.equal(last().at,first+round*10000);
    await credit();
  }
  assert.equal(side.length,before,'不应再向失效文档发送消息');
  const count = requests.length;
  now += 180000;
  alarm();
  await idle();
  await tick(0);
  assert.equal(requests.length,count+1);
  await credit();
  await tick(9999);
  assert.equal(requests.length,count+1);
  await tick(1);
  assert.equal(requests.length,count+2);
  await passed('连续六次每十秒查询，休眠三分钟后只补一次并恢复正常节奏');

  last().respond({},429,{'retry-after':'74'});
  await idle();
  const limited = await get();
  assert.equal(limited.error,'limited');
  assert.equal(limited.stale,true);
  assert.equal(limited.next,now+74000);
  const paused = requests.length;
  await tick(30000);
  await manual();
  alarm();
  await idle();
  reboot();
  await idle();
  await tick(43999);
  assert.equal(requests.length,paused);
  await tick(1);
  assert.equal(requests.length,paused+1);
  await credit(0);
  assert.equal(badge.text,'0');
  await tick(10000);
  last().reject(Error('模拟断网'));
  await idle();
  const offline = await get();
  assert.equal(offline.error,'network');
  assert.equal(offline.stale,true);
  assert(offline.next>now+10000);
  const delayed = requests.length;
  await tick(offline.next-now-1);
  assert.equal(requests.length,delayed);
  await tick(1);
  assert.equal(requests.length,delayed+1);
  await credit(-1);
  assert.equal(badge.text,'欠费');
  await passed('限流等待跨手动刷新、闹钟及后台重启生效，断网退避后可显示零和负值');

  windows = [{...normal,incognito:true}];
  chrome.windows.onRemoved.fire(1);
  await idle();
  const stopped = requests.length;
  await tick(60000);
  alarm();
  await idle();
  assert.equal(requests.length,stopped);
  windows = [normal];
  chrome.windows.onCreated.fire(normal);
  await idle();
  assert.equal(requests.length,stopped+1);
  const pending = last();
  windows = [];
  chrome.windows.onRemoved.fire(1);
  await idle();
  assert(pending.signal.aborted);
  await tick(60000);
  assert.equal(requests.length,stopped+1);
  windows = [normal];
  chrome.windows.onCreated.fire(normal);
  await idle();
  assert.equal(requests.length,stopped+2);
  pending.respond({total_available:9999});
  await idle();
  assert.equal((await get()).busy,true);
  await credit();
  checkView(await get(),4235);
  await passed('只有隐私窗口或已闭窗时暂停，取消在途查询，重开后忽略旧响应');

  await tick(10000);
  const hanging = last();
  hanging.signal.addEventListener('abort',()=>hanging.reject(Error('模拟网络取消')),{once:true});
  await tick(8500);
  assert(hanging.signal.aborted);
  const timeout = await get();
  assert.equal(timeout.error,'timeout');
  assert(timeout.stale && !timeout.busy && timeout.next>now);
  const timeoutCount = requests.length;
  await tick(timeout.next-now);
  assert.equal(requests.length,timeoutCount+1);
  await credit();
  assert.equal((await get()).error,'');
  await passed('请求超时会中止读取，等待重试后恢复');

  await tick(10000);
  last().respond({},401);
  await idle();
  const expired = await get();
  assert.equal(expired.error,'expiredSession');
  assert.equal(expired.hasSession,false);
  checkView(expired,null);
  const expiredCount = requests.length;
  await tick(120000);
  alarm();
  await manual();
  assert.equal(requests.length,expiredCount);
  connect().onMessage.fire(input);
  await idle();
  assert.equal(requests.length,expiredCount+1);
  const active = last();
  await send({type:'balance:clear'},settings);
  assert(active.signal.aborted);
  active.respond({total_available:1});
  await idle();
  reboot();
  await idle();
  await tick(60000);
  assert.equal(requests.length,expiredCount+1);
  checkView(await get(),null);
  await passed('会话失效或主动清除后停止查询，迟到结果与后台重启均不恢复旧余额');
}
main().catch(error=>{console.error(error);process.exitCode=1});
