'use strict';
// 用法：node contract.cjs [解压后的扩展目录]
// 此脚本离线核对发行内容，并模拟消息与按键。原生菜单外观需在浏览器中另测。
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');

const root = path.resolve(process.argv[2] || path.join(__dirname, '../extension'));
const data = name => fs.readFileSync(path.join(root,name));
const js = name => data(name).toString('utf8');
// 新对话脚本和图标来自 3.0.0 发行包，圆环脚本和样式来自 3.1.0 发行版。
const original = {
  'quota-ring.js':'98f074df335cf365ba3f9e35fd9b8cfb805124e9a1184b9c6d4e3a7d19ad90f7',
  'quota-ring.css':'019ef08034cc4e8fa909f0cf8c816d09a6805c79101543f4bde4cb1d844219d2',
  'new-conversation.js':'2281a30428e47f2179c24f5197f9ab3231e8b0a038fd057c48428f2c7dee373c',
  'open-tab.js':'091a51337d7eb1f64a49da578af10d3ab24851d798260cff212f612816662ea6',
  'icons/16.png':'114d1ed0fa79771a9deaed39d723107a33ae05e250d79ebb104958e4a4948edc',
  'icons/32.png':'d5c3897f559ff230a4d424315202777674c4c598074a4192177485c98c5335d6',
  'icons/48.png':'3a113d97c50b218cd7500bbc2446a3781982999678ea036b9f3028dccf5dac3a',
  'icons/128.png':'1fd8fb80c709a8ecd6a539a0fb02ebe8cc421277914877ced88252a9ecdc4b63'
};
function inventory(dir) {
  return fs.readdirSync(dir,{withFileTypes:true}).flatMap(item => {
    const file=path.join(dir,item.name);
    if (item.isDirectory()) return inventory(file);
    assert(item.isFile(),file);
    return [path.relative(root,file).split(path.sep).join('/')];
  });
}
const releaseFiles = [...Object.keys(original), 'manifest.json', 'background.js',
  'balance-core.js', 'balance-sidebar.js', 'balance-sidebar.css',
  'popup.html', 'popup.js', 'popup.css', 'settings.css', 'settings.html', 'settings.js', 'credit-client.js', 'credit-core.js'];
assert.deepEqual(inventory(root).sort(),releaseFiles.slice().sort());
for (const [name,sha] of Object.entries(original)) {
  assert.equal(createHash('sha256').update(data(name)).digest('hex'),sha,name);
}
const m=JSON.parse(js('manifest.json'));
assert.equal(m.manifest_version,3);
assert.equal(m.version,'3.4.2');
assert.deepEqual(m.icons,Object.fromEntries([16,32,48,128].map(n=>[n,'icons/'+n+'.png'])));
assert.deepEqual(m.background,{service_worker:'background.js'});
assert.deepEqual(m.permissions.slice().sort(),['alarms','storage']);
assert.deepEqual(m.host_permissions,['https://api.openai.com/*']);
assert.deepEqual(m.options_ui,{page:'settings.html',open_in_tab:true});
assert(m.content_security_policy.extension_pages.includes('connect-src https://api.openai.com/v1/dashboard/billing/credit_grants;'));
assert.equal((js('credit-client.js').match(/fetch\s*\(/g)||[]).length,1);
assert(!/chrome\.(?:cookies|webRequest|debugger)|navigator\.clipboard|localStorage|console\./.test(releaseFiles.filter(f=>f.endsWith('.js')).map(js).join('\n')));
assert.equal(createHash('sha256').update(Buffer.from(m.key,'base64')).digest('hex').slice(0,32)
  .replace(/./g,s=>String.fromCharCode(97+parseInt(s,16))), 'nhffdljaepbojpehocajmeikccjaejdp');
for(const f of ['background.js','balance-sidebar.js','popup.js','settings.js','credit-core.js']){
  assert(!/tabs\.(create|update|reload|remove)|windows\.create|window\.open|fetch\s*\(/.test(js(f)),f);
}
assert.equal(m.action.default_popup,'popup.html');
for(const key of ['optional_permissions','optional_host_permissions',
  'externally_connectable','web_accessible_resources','options_page']) {
  assert(!Object.hasOwn(m,key),'意外增加清单字段 '+key);
}
const sites=['https://chatgpt.com','https://chat.deepseek.com'];
assert.equal(m.content_scripts.length,3);
const [chat,quota,sidebar]=m.content_scripts;
assert.deepEqual(chat,{matches:sites.map(site=>site+'/*'),js:['new-conversation.js'],run_at:'document_start'});
assert.deepEqual({world:'ISOLATED',all_frames:false,...quota},
  {matches:[sites[0]+'/*'],js:['quota-ring.js'],css:['quota-ring.css'],run_at:'document_idle',world:'ISOLATED',all_frames:false});
assert.deepEqual({world:'ISOLATED',all_frames:false,...sidebar},
  {matches:[sites[0]+'/*'],js:['balance-sidebar.js'],css:['balance-sidebar.css'],run_at:'document_idle',world:'ISOLATED',all_frames:false});
const all=releaseFiles.filter(n=>/\.(js|html|json)$/.test(n)).map(js).join('\n');
assert(!/nativeMessaging|connectNative|sendNativeMessage|\/organization\/costs|balance:(?:sample|mode|setup)|费用估算|预估余额|官网快照|本机配置|platform\.js/.test(all),'旧余额来源残留');
assert.equal((all.match(/\bfetch\s*\(/g)||[]).length,1);
assert(js('credit-client.js').includes("const url = 'https://api.openai.com/v1/dashboard/billing/credit_grants'"));
for(const filename of releaseFiles.filter(file => file.endsWith('.js'))) {
  const source = js(filename);
  assert(source.trim().length > 0,filename);
  new vm.Script(source,{filename});
}
console.log('通过：文件清单，旧版新对话、圆环和四张图标逐字节核对，权限、站点隔离与脚本语法。');

const calls=[];
let handler;
const id='offline-test';
const chrome={runtime:{id,onMessage:{addListener(cb){assert(!handler);handler=cb;}}},
  tabs:{create(tab){calls.push({...tab});}}};
vm.runInNewContext(js('open-tab.js'),{chrome},{timeout:500});
assert.equal(typeof handler,'function');
const base={id,frameId:0,tab:{windowId:3,index:12},origin:sites[0],url:sites[0]+'/c/test?private=value'};
for(const origin of sites){
  handler('open-new-chat',{...base,origin});
  assert.deepEqual(calls.splice(0),[{url:origin+'/',windowId:3,index:13,active:false}]);
}
for(const wrong of [{frameId:1},{id:'different'},{tab:null},{origin:'https://chatgpt.com.example.org'},
  {origin:'http://chatgpt.com'},{origin:'https://example.org'},{origin:null}]) {
  handler('open-new-chat',{...base,...wrong});
}
for(const msg of [null,'quota','open-new-chat ',{type:'open-new-chat',url:'https://example.org'}])handler(msg,base);
assert.deepEqual(calls,[]);
console.log('通过：双站右侧后台开页，拒绝跨来源、子帧、无标签页、外部扩展或无效消息。');

// 仅模拟旧版用到的 DOM 表面，确保右键临时链接还原，中键与组合点击只调固定消息。
// 此处不声称真实浏览器的 CSS 匹配或原生菜单已经验证。
function simulate(origin, label, modern) {
  const listeners={},sent=[],jobs=[];
  const parent={children:[]};
  function insert(container,node,next) {
    node.remove();
    const at=next ? container.children.indexOf(next) : container.children.length;
    assert(at>=0);
    container.children.splice(at,0,node);
    node.parentNode=container;
  }
  class Element {
    constructor(text=''){
      this.textContent=text;this.children=[];this.style={};
      if(modern)this.moveBefore=(node,next)=>insert(this,node,next);
    }
    remove(){
      if(this.parentNode)this.parentNode.children.splice(this.parentNode.children.indexOf(this),1);
      this.parentNode=null;
    }
    before(node){insert(this.parentNode,node,this);}
    append(node){insert(this,node,null);}
    closest(selectors) {
      if(selectors.startsWith('button,'))return this;
      return selectors.startsWith('nav,')?parent:null;
    }
    getAttribute(){return null;}
    querySelector(){return null;}
    matches(){return false;}
  }
  if(modern) parent.moveBefore=(node,next)=>insert(parent,node,next);
  vm.runInNewContext(js('new-conversation.js'),{
    location:{origin},Element,
    window:{addEventListener(type,cb,capture){assert(capture);listeners[type]=cb;}},
    chrome:{runtime:{sendMessage(message){sent.push(message);}}},
    document:{createElement(tag){assert.equal(tag,'a');return new Element();}},
    setTimeout(fn,delay){assert.equal(delay,0);jobs.push(fn);}
  },{timeout:500});
  const target=new Element(label);insert(parent,target,null);
  function fire(type,button,props={}){
    let prevent=false,stop=false;
    listeners[type]({isTrusted:true,button,target,...props,
      preventDefault(){prevent=true;},stopPropagation(){stop=true;}});
    return [prevent,stop];
  }
  assert.deepEqual(fire('contextmenu',2),[false,true]);
  assert.equal(target.parentNode.href,origin+'/');
  assert.equal(parent.children.length,1);
  assert.equal(jobs.length,1);jobs.shift()();
  assert.equal(target.parentNode,parent);
  assert.deepEqual(parent.children,[target]);
  assert.deepEqual(fire('contextmenu',2,{isTrusted:false}),[false,false]);
  assert.deepEqual(fire('click',0),[false,false]);
  assert.deepEqual(fire('click',0,{ctrlKey:true,isTrusted:false}),[false,false]);
  assert.deepEqual(fire('mousedown',1),[true,false]);
  assert.deepEqual(fire('auxclick',1),[true,true]);
  assert.deepEqual(fire('click',0,{ctrlKey:true}),[true,true]);
  assert.deepEqual(fire('click',0,{metaKey:true}),[true,true]);
  target.textContent='用量';
  assert.deepEqual(fire('click',0,{ctrlKey:true}),[false,false]);
  assert.deepEqual(fire('contextmenu',2),[false,false]);
  assert.deepEqual(sent,Array(3).fill('open-new-chat'));
  assert.equal(jobs.length,0);
}
for(const modern of [true,false]){
  simulate(sites[0],'新聊天',modern);
  simulate(sites[1],'开启新对话',modern);
}
console.log('通过：双站新对话左右键、中键、组合点击、临时链接还原及用量按钮不受干扰的离线模拟。');
