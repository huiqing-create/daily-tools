'use strict';
// 全程离线。只给脚本提供本文件构造的请求、响应、时钟和虚构输入。
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(process.argv[2] || path.join(__dirname, '../extension'));
const token = 'sess-' + 'offline-example-'.repeat(2);
const org = 'org-example-a';
const other = 'org-example-b';
const pair = {token, org};
const privateText = '虚构的错误详情 ' + token + ' ' + org;
const endpoint = 'https://api.openai.com/v1/dashboard/billing/credit_grants';
const now = Date.UTC(2030, 0, 1);
let logged = false;
let mockFetch;
let count = 0;
const context = vm.createContext({
  TextDecoder,
  Date:class extends Date {static now() {return now;}},
  console:new Proxy({}, {get:() => () => {logged = true;}}),
  fetch:(...args) => mockFetch(...args)
});
for (const filename of ['credit-core.js', 'credit-client.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, filename), 'utf8'), context, {filename, timeout:500});
}
const client = vm.runInContext('creditClient', context);

// 模拟流式 Response，记录是否读取、取消和释放了响应体。
function makeResponse({status = 200, headers = {}, chunks, body, onRead}, trace) {
  const fields = {'content-type':'application/json', ...headers};
  const parts = chunks === undefined ? [Buffer.from(JSON.stringify(body ?? {total_available:1.005}))] : chunks;
  let index = 0;
  return {
    status,
    headers:{get:name => fields[name.toLowerCase()] ?? null},
    body:parts === null ? null : {
      getReader() {
        trace.opened++;
        return {
          async read() {
            onRead?.(index);
            return index < parts.length ? {done:false, value:parts[index++]} : {done:true};
          },
          async cancel() {trace.cancelled++;},
          releaseLock() {trace.released++;}
        };
      }
    }
  };
}

async function check(name, expected, options = {}) {
  const controller = new AbortController();
  const calls = [];
  const trace = {opened:0, cancelled:0, released:0};
  const response = makeResponse({...options, onRead:index => options.onRead?.(index, controller)}, trace);
  mockFetch = async (url, init) => {
    calls.push({url, init});
    options.onFetch?.(controller);
    if (init.signal.aborted) throw new Error(privateText);
    return response;
  };
  const input = Object.hasOwn(options, 'input') ? options.input : pair;
  const result = await client.request(input, controller.signal);
  assert.equal(logged, false, name + ' 不应写入控制台');
  for (const text of [privateText, token, org, other]) {
    assert.ok(!JSON.stringify(result).includes(text), name + ' 不应返回凭证、组织或原始错误');
  }
  assert.deepEqual({...result}, expected, name);
  assert.equal(calls.length, options.local ? 0 : 1, name + ' 请求次数');
  if (calls.length) {
    const {url, init} = calls[0];
    assert.equal(url, endpoint, name);
    assert.equal(init.signal, controller.signal, name);
    assert.deepEqual({...init, headers:{...init.headers}}, {
      method:'GET', redirect:'error', credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer',
      signal:controller.signal,
      headers:{Accept:'application/json', Authorization:'Bearer ' + token, 'OpenAI-Organization':options.org ?? org}
    }, name + ' 固定请求地址、凭证和请求选项');
  }
  const opened = options.local || options.unread ? 0 : 1;
  assert.deepEqual(trace, {opened, cancelled:options.cancelled ? 1 : 0, released:opened}, name + ' 响应流');
  count++;
}

async function run() {
  const schema = {error:'schema'};
  const mismatch = {error:'organization'};
  const timeout = {error:'timeout'};
  const success = {ok:true, cents:101};
  const fail = () => {throw new Error(privateText);};
  const errorBody = {total_available:1.005, error:{message:privateText}};
  for (const input of [
    null, undefined, {}, {token, org:''}, {token:'sk-' + 'x'.repeat(30), org},
    {token:'sess-short', org}, {token:'sess-' + 'x'.repeat(4100), org},
    {token:token + '\r\nCookie: fake', org}, {token, org:org + '\n' + other},
    {token, org:'org-' + 'a'.repeat(125)}, {token:123, org}, {token, org:[]}
  ]) await check('无效输入在本地拒绝', {error:'session'}, {input, local:true});

  await check('规范化手填字段并精确舍入', success, {input:{token:'  bEaReR\t' + token + ' ', org:' ' + org + ' '}});
  await check('负半分', {ok:true, cents:-1}, {body:{total_available:'-0.005'}});
  await check('真实零余额', {ok:true, cents:0}, {body:{total_available:0}});
  await check('不可由明细推导余额', schema, {body:{total_granted:7, total_used:2, grants:{data:[]}}});
  await check('成功状态携带错误', schema, {body:errorBody});

  // 组织响应头可能只给名称或别名。重复头在 Fetch 中合并为逗号分隔值。
  const summary = {object:'credit_summary', total_available:42.3456789};
  const balance = {ok:true, cents:4235};
  const orgHeader = value => ({'openai-organization':value});
  const alias = 'example-team';
  await check('无组织响应头时读取可用余额', balance, {body:summary});
  for (const [name, value] of [
    ['组织名称', 'Example Team'], ['组织别名', alias], ['相同组织 ID', org],
    ['首尾带空白的组织 ID', ' \t' + org + '  '], ['仅空白', ' \t '],
    ['引号包围的相同组织 ID', '"' + org + '"'],
    ['别名与相同组织 ID 合并', alias + ', ' + org], ['相同 ID 重复', org + ', ' + org]
  ]) await check(name + '不阻止读取余额', balance, {headers:orgHeader(value), body:summary});

  for (const value of [' ' + other + ' ', '"' + other + '"', alias + ', ' + other, org + ', ' + other, other + ', ' + org]) {
    await check('响应头中有冲突的组织 ID 时不读正文', mismatch, {
      headers:orgHeader(value), body:summary, unread:true
    });
  }
  for (const fields of [
    {organization_id:other}, {organization:{id:other}}, {organization_id:org, organization:{id:other}},
    {organization_id:alias}, {organization:{id:alias}}
  ]) await check('组织别名不能覆盖正文中的 ID 冲突', mismatch, {
    headers:orgHeader(alias), body:{...summary, ...fields}
  });
  await check('名称响应头下仍要求顶层可用余额', schema, {
    headers:orgHeader('Example Team'), body:{object:'credit_summary', total_granted:100}
  });
  await check('会话失效优先于组织校验', {error:'expiredSession'}, {
    status:401, headers:orgHeader(other), body:errorBody, unread:true
  });

  await check('响应头组织不符时不读正文', mismatch, {headers:{'openai-organization':other}, unread:true});
  await check('响应头正确但正文组织不符', mismatch, {
    headers:{'openai-organization':org}, body:{total_available:1, organization_id:other}
  });
  await check('嵌套组织不符', mismatch, {body:{total_available:1, organization:{id:other}}});
  await check('切换组织后发送新组织并核对返回值', success, {
    input:{token, org:other}, org:other, headers:{'openai-organization':other},
    body:{total_available:1.005, organization_id:other}
  });

  for (const [status, expected, retry] of [
    [401, {error:'expiredSession'}], [403, {error:'forbidden'}],
    [429, {error:'limited', retry:42}, '42'],
    [429, {error:'limited', retry:86400}, '999999'],
    [429, {error:'limited', retry:12}, new Date(now + 12000).toUTCString()],
    [429, {error:'limited', retry:0}, new Date(now - 3000).toUTCString()],
    [429, {error:'limited', retry:0}, '无效时间'],
    [408, {error:'network', retry:0}], [503, {error:'network', retry:5}, '5'],
    [500, {error:'network', retry:0}], [302, schema], [307, schema], [400, schema], [204, schema]
  ]) await check('HTTP ' + status, expected, {
    status, headers:{'retry-after':retry, location:'https://redirect.invalid/'}, body:errorBody, unread:true
  });
  await check('网络或重定向遭拒时不重试', {error:'network'}, {onFetch:fail, unread:true});
  await check('接收响应头前超时', timeout, {onFetch:controller => controller.abort(), unread:true});
  await check('正文读取中断', {error:'network'}, {onRead:fail});
  await check('正文读取时超时', timeout, {onRead:(_, controller) => {controller.abort(); fail();}});
  await check('读完正文时恰好超时', timeout, {onRead:(i, controller) => {if (i === 1) controller.abort();}});

  for (const type of [null, 'text/html', 'application/jsonp']) {
    await check('拒绝错误响应类型', schema, {headers:{'content-type':type}, unread:true});
  }
  await check('缺少响应流', schema, {chunks:null, unread:true});
  await check('空正文', schema, {chunks:[]});
  await check('拒绝损坏的 JSON', schema, {chunks:[Buffer.from(privateText)]});
  await check('拒绝非法 UTF-8', schema, {chunks:[Buffer.from('{"total_available":1,"value":"'), Buffer.from([255]), Buffer.from('"}')]});
  const utf8 = Buffer.from('{"total_available":1.005,"value":"虚构"}');
  const cut = utf8.indexOf('虚') + 1;
  await check('多字节字符跨块', success, {headers:{'content-type':'Application/JSON; charset=UTF-8'},
    chunks:[utf8.subarray(0, cut), utf8.subarray(cut)]});
  const limit = 1024 * 1024;
  const full = [utf8, Buffer.alloc(limit - utf8.byteLength, 32)];
  await check('声明长度超限时不读正文', schema, {headers:{'content-length':String(limit + 1)}, unread:true});
  await check('恰好一兆字节', success, {headers:{'content-length':String(limit)}, chunks:full});
  for (const length of [null, '1']) {
    await check('按实际字节数中断超限流', schema, {
      headers:{'content-length':length}, chunks:[...full, Buffer.from(' ')], cancelled:true
    });
  }
  console.log('通过 ' + count + ' 项赠金客户端离线检查，覆盖请求隔离、HTTP 错误、超时、响应流与金额精度。');
}
run().catch(error => {console.error(error); process.exitCode = 1;});
