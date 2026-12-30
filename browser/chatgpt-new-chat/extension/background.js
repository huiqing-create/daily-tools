'use strict';
importScripts('open-tab.js','balance-core.js','credit-core.js','credit-client.js');

// 唯一余额来源是 credit_grants。网页只能订阅脱敏后的读数和报告 ChatGPT 用量。
const PERIOD=10000, FRESH=90000, WATCH='balance:watch';
const popup=chrome.runtime.getURL('popup.html'), settingsPage=chrome.runtime.getURL('settings.html');
const session=chrome.storage.session, config=chrome.storage.local;
const ignore=()=>{};
const initial=()=>({version:342,hasSession:false,direct:null,subscribers:{},error:'session',
  checks:0,lastCheck:0,next:0,failures:0});
let requestId=0, controller=null, timer=0, deadline=0, inFlight=false;

// 只保留之前的提醒偏好。升级时不接受其他版本留下的余额或会话。
async function initialize() {
  await Promise.all([session,config].map(store=>store.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'})));
  await config.remove('mode');
  const {state}=await session.get('state');
  if(state?.version!==342){
    await session.remove('vault');
    await session.set({state:initial()});
  }
}
let serial=initialize();
function run(task) {
  const result=serial.then(async()=>{
    const {state}=await session.get('state');
    return task(state?.version===342?state:initial());
  });
  serial=result.catch(ignore);
  return result;
}
const save=s=>session.set({state:s});
async function snapshot(s) {
  const {enabled,thresholdCents}=await config.get({enabled:false,thresholdCents:1000});
  const quota=Object.values(s.subscribers).sort((a,b)=>b.at-a.at)[0]?.quota||null;
  const active=s.hasSession?s.direct:null;
  return {mode:'direct',hasSession:s.hasSession,busy:inFlight,enabled,thresholdCents,quota,
    next:s.next,error:s.error,checks:s.checks,lastCheck:s.lastCheck,
    source:active?'direct':'',cents:active?.cents??null,at:active?.at||0,
    stale:!active||Date.now()-active.at>=FRESH||!!s.error};
}
async function badge(state) {
  const {cents,at,error,busy,stale,enabled,thresholdCents,checks,lastCheck}=state;
  const ready=!stale && balanceCore.valid(cents);
  const low=ready && enabled && cents<thresholdCents;
  const hint=({session:'请打开余额配置',expiredSession:'会话已失效',forbidden:'会话无访问权限',
    organization:'请核对组织',schema:'未确认可用余额',limited:'限流，等待重试',
    network:'暂时无法连接',timeout:'读取超时'})[error];
  const text=ready?balanceCore.badge(cents):error==='session'?'设置':error?'!':busy?'…':'—';
  const color=low?'#BA4126':ready?'#0F766E':'#576375';
  const title=[ready?'OpenAI API 赠金余额 '+balanceCore.money(cents):'OpenAI API',
    ready?'更新于 '+new Date(at).toLocaleString('zh-CN'):'',low?'低于提醒金额':'',hint,
    lastCheck?'最近检查 '+new Date(lastCheck).toLocaleTimeString('zh-CN',{hourCycle:'h23'})+' · 第 '+checks+' 次':'']
    .filter(Boolean).join(' · ');
  await Promise.all([chrome.action.setBadgeBackgroundColor({color}),chrome.action.setBadgeText({text}),chrome.action.setTitle({title})]);
}
function sidebarView({cents,at,error,source,enabled,thresholdCents,busy,stale,mode,next}){
  return {cents,at,error,source,enabled,thresholdCents,busy,stale,mode,next};
}
async function publish(s,onlyPopup=false) {
  await save(s);
  const view=await snapshot(s);
  chrome.runtime.sendMessage({type:'balance:update',state:view}).catch(ignore);
  if(!onlyPopup) {
    await badge(view);
    const state=sidebarView(view);
    for(const [tab,sub] of Object.entries(s.subscribers)){
      chrome.tabs.sendMessage(Number(tab),{type:'balance:update',state},{documentId:sub.doc}).catch(ignore);
    }
  }
  return view;
}
function plan(next) {
  clearTimeout(timer);
  const generation=requestId;
  timer=setTimeout(()=>run(s=>generation===requestId&&wake(s)).catch(ignore),Math.max(10,next-Date.now()));
}
function stopCurrent() {
  ++requestId;
  clearTimeout(timer);
  clearTimeout(deadline);
  inFlight=false;
  if(controller) {controller.abort();controller=null;}
}

async function refresh(s,manual=false) {
  const now=Date.now();
  if(inFlight||!s.hasSession) return snapshot(s);
  if(s.next>now && (!manual || s.error==='limited' || now-s.started<1500)){
    plan(s.next);
    return snapshot(s);
  }
  clearTimeout(timer);
  inFlight=true;
  s.started=now;s.next=now+PERIOD;
  await save(s);
  const {vault}=await session.get('vault');
  if(!vault) return finishDirect(s,{error:'session'});
  const id=++requestId;
  const call=controller=new AbortController();
  deadline=setTimeout(()=>call.abort(),8500);
  // 不占用串行队列等待网络，可随时取消、换组织或清除会话。
  creditClient.request(vault,call.signal).catch(()=>({error:'network'})).then(
    result=>run(a=>id===requestId && finishDirect(a,result))
  ).catch(ignore);
  return snapshot(s);
}
async function finishDirect(s,msg) {
  if(!inFlight)return;
  clearTimeout(deadline);
  controller=null;
  inFlight=false;
  const now=Date.now();
  s.lastCheck=now;
  s.checks++;
  if(msg.ok===true && balanceCore.valid(msg.cents)){
    s.direct={at:now,cents:msg.cents};
    s.error='';s.failures=0;
    s.next=Math.max(now+100,s.started+PERIOD);
  }else{
    s.error=msg.error||'schema';
    if(['expiredSession','forbidden','organization','schema','session'].includes(s.error)){
      // 永久错误停止查询，清除本次会话及同一组织的旧读数。
      await session.remove('vault');
      s.hasSession=false;s.direct=null;s.next=0;s.failures=0;
    }else{
      s.failures++;
      const retry=Number.isInteger(msg.retry)?Math.min(86400,Math.max(0,msg.retry))*1000:0;
      s.next=now+Math.max(retry,Math.min(300000,PERIOD*2**Math.min(5,s.failures)));
      if(s.error==='limited'||retry) await session.set({deferUntil:s.next});
    }
  }
  if(s.next)plan(s.next);
  return publish(s);
}
async function changeSession(s,vault) {
  stopCurrent();
  const next={...initial(),subscribers:s.subscribers};
  if(vault) {
    const {deferUntil=0}=await session.get('deferUntil');
    next.hasSession=true;
    next.error='';
    if(deferUntil>Date.now()){next.error='limited';next.next=deferUntil;}
    await session.set({state:next,vault});
    await wake(next);
  } else {
    await session.remove('vault');
  }
  return publish(next);
}
function trustedSettings(sender){
  return sender?.id===chrome.runtime.id && sender.url===settingsPage &&
    sender.frameId===0 && !!sender.tab && !sender.tab.incognito;
}
// 只允许顶层设置页走一次性端口提交。不会在 runtime 事件中广播密钥。
chrome.runtime.onConnect.addListener(p=>{
  if(p.name!=='credit-save'||!trustedSettings(p.sender)){p.disconnect();return;}
  let used=false;
  const reply=message=>{try{p.postMessage(message);}catch{}};
  p.onMessage.addListener(m=>{
    if(used)return;
    used=true;
    const vault=m?.type==='balance:saveSession'&&creditClient.normalize(m.token,m.org);
    if(!vault){reply({invalid:true});return;}
    run(s=>changeSession(s,vault)).then(reply,()=>reply({unavailable:true}));
  });
});

chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(sender.id!==chrome.runtime.id || !msg || typeof msg.type!=='string') return;
  const tabId=sender.tab?.id;
  const top=Number.isInteger(tabId) && sender.frameId===0 && !sender.tab.incognito;
  const chat=top && sender.origin==='https://chatgpt.com' && sender.url?.startsWith('https://chatgpt.com/');
  const options=trustedSettings(sender);
  const ui=(sender.url===popup && !sender.tab?.incognito)||options;
  let task;
  if(ui && msg.type==='balance:configure') {
    chrome.runtime.openOptionsPage().then(()=>reply({ok:true}),()=>reply({ok:false}));return true;
  } else if(options && msg.type==='balance:clear') task=s=>changeSession(s,null);
  else if(ui && msg.type==='balance:get') task=snapshot;
  else if(ui && msg.type==='balance:refresh') task=s=>refresh(s,true);
  else if(ui && msg.type==='balance:settings' && typeof msg.enabled==='boolean' &&
      Number.isInteger(msg.thresholdCents) && msg.thresholdCents>=1 && msg.thresholdCents<=99999999) {
    task=async s=>{
      await config.set({enabled:msg.enabled,thresholdCents:msg.thresholdCents});
      return publish(s);
    };
  } else if(chat && msg.type==='balance:get' && sender.documentId) {
    task=async s=>{
      if(s.subscribers[tabId]?.doc!==sender.documentId) {
        s.subscribers[tabId]={doc:sender.documentId,at:0,quota:null};await save(s);
      }
      return sidebarView(await snapshot(s));
    };
  } else if(chat && msg.type==='balance:quota' && sender.documentId) {
    const q=msg.quota;
    if(q!==null && !(q && ['week','five'].includes(q.period) && Number.isInteger(q.value) && q.value>=0 && q.value<=100)) return;
    task=async s=>{
      s.subscribers[tabId]={doc:sender.documentId,at:Date.now(),quota:q&&{period:q.period,value:q.value}};
      await publish(s,true);return true;
    };
  } else return;
  run(task).then(reply,()=>reply(null));
  return true;
});
chrome.tabs.onActivated.addListener(({tabId})=>run(async s=>{
  const tab=s.subscribers[tabId];
  if(tab) {tab.at=Date.now();await publish(s,true);}
}).catch(ignore));
chrome.tabs.onUpdated.addListener((id,change)=>{
  if(change.status!=='complete') return;
  run(async s=>{
    const sub=s.subscribers[id];
    if(!sub?.doc) return;
    const exists=await chrome.tabs.sendMessage(id,{type:'balance:ping'},{documentId:sub.doc}).catch(()=>false);
    if(!exists) {delete s.subscribers[id];await publish(s,true);}
  }).catch(ignore);
});
chrome.tabs.onRemoved.addListener(id=>run(async s=>{
  if(s.subscribers[id]) {delete s.subscribers[id];await publish(s,true);}
}).catch(ignore));

// 仅在普通浏览器窗口存在时轮询。休眠、后台挂起后只补一次。
async function wake(s) {
  if(!s.hasSession) return;
  const windows=await chrome.windows.getAll({windowTypes:['normal']});
  if(!windows.some(w=>!w.incognito)) {
    const pending=inFlight;
    stopCurrent();
    if(pending){s.next=0;await save(s);}
    return;
  }
  if(inFlight)return;
  if(s.next>Date.now()) plan(s.next);
  else await refresh(s);
}
const onWake=()=>run(wake).catch(ignore);
chrome.runtime.onStartup.addListener(onWake);
chrome.runtime.onInstalled.addListener(onWake);
chrome.windows.onCreated.addListener(onWake);
chrome.windows.onRemoved.addListener(onWake);
chrome.alarms.onAlarm.addListener(a=>{ if(a.name===WATCH) onWake(); });
run(async s=>{
  if(!await chrome.alarms.get(WATCH)) await chrome.alarms.create(WATCH,{periodInMinutes:1});
  await badge(await snapshot(s));
  await wake(s);
}).catch(ignore);
