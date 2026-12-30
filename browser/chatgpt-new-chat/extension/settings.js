'use strict';

const el = id => document.getElementById(id);
const errors = {
  expiredSession: '请重新填写会话凭证和组织 ID。',
  forbidden: '当前会话无权读取余额，请核对组织和权限。',
  schema: '未能读取可用余额，请到官网查看并重新配置会话。',
  organization: '接口已响应，但返回的组织 ID 与填写值不同。已停止查询，请核对 Platform 当前组织。',
  timeout: '查询超时，后台将自动重试。',
  limited: '官网接口暂时限制了查询频率，后台将稍后重试。',
  network: '连接失败，请检查网络。后台将自动重试。'
};
const money = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', currencyDisplay: 'code'});
const clock = new Intl.DateTimeFormat('zh-CN', {month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23'});
let current;
let pending = false;
let revision = 0;

function feedback(message = '', invalid = false) {
  el('feedback').textContent = message;
  el('feedback').classList.toggle('invalid', invalid);
}
function controls() {
  const locked = pending || !current;
  for (const id of ['token', 'org', 'save']) el(id).disabled = locked;
  el('clear').disabled = locked || !current.hasSession;
}
function resetFields() {
  el('token').value = '';
  el('org').value = '';
}
function validState(state) {
  return state?.mode === 'direct' && typeof state.hasSession === 'boolean';
}
function validTime(value) {
  return Number.isSafeInteger(value) && value > 0 && Number.isFinite(new Date(value).getTime());
}

// 后台通知只更新状态，保留用户尚未提交的输入。
function render(state) {
  current = state;
  const {hasSession, busy, error, source, stale, cents, at, lastCheck} = state;
  const known = hasSession && source === 'direct' && Number.isSafeInteger(cents) &&
    Math.abs(cents) <= 999999999999 && validTime(at);
  const connected = known && !error && stale === false;
  const failed = !!error && error !== 'session';
  el('save').textContent = hasSession ? '更新会话' : '保存会话';
  el('source').textContent = known && !connected ? 'OpenAI API 上次可用余额' : 'OpenAI API 可用余额';
  el('amount').textContent = known ? money.format(cents / 100) : '—';
  el('status').textContent = busy && !connected ? '正在查询' :
    error === 'expiredSession' ? '会话已过期' :
    failed ? '查询失败' :
    !hasSession || error === 'session' ? '未配置会话' :
    connected ? '官网接口已连接' :
    known ? '数据已过期' : '等待验证会话';
  el('status').classList.toggle('connected', connected);
  el('status').classList.toggle('failed', failed && !busy);
  const times = ['上次刷新 ' + (known ? clock.format(at) : '—')];
  if (failed && validTime(lastCheck) && lastCheck !== at) times.push('最近查询 ' + clock.format(lastCheck));
  el('time').textContent = times.join(' · ');
  el('hint').textContent = failed && !busy ?
    (Object.hasOwn(errors, error) ? errors[error] : '暂时无法查询余额，请到官网查看。') : '';
  controls();
}

// 仅在用户主动保存时，通过专用端口向后台提交，收到结果立即断开。
function submitSession(token, org) {
  return new Promise((resolve, reject) => {
    const port = chrome.runtime.connect({name: 'credit-save'});
    const timer = setTimeout(() => finish(null), 20000);
    function finish(reply) {
      clearTimeout(timer);
      port.disconnect();
      resolve(reply);
    }
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      clearTimeout(timer);
      reject();
    });
    port.onMessage.addListener(finish);
    try {
      port.postMessage({type: 'balance:saveSession', token, org});
    } catch {
      finish(null);
    }
  });
}

async function request(type, send) {
  if (pending) return;
  pending = true;
  controls();
  feedback();
  const before = revision;
  try {
    const result = await send();
    if (result?.invalid) {
      feedback('未保存，请检查凭证和组织 ID。只填写对应的值。', true);
      return;
    }
    if (!validState(result)) throw new Error();
    if (before === revision) render(result);
    if (type === 'save' && current.hasSession) feedback('会话已保存到本机内存。');
    if (type === 'clear' && !current.hasSession) feedback('已清除本机会话。');
  } catch {
    if (!current) el('status').textContent = '后台未连接';
    feedback('未收到扩展后台的确认，请重新打开设置页核对。', true);
  } finally {
    pending = false;
    controls();
  }
}

el('save').addEventListener('click', () => {
  const token = el('token').value.trim().replace(/^Bearer\s+/i, '');
  const org = el('org').value.trim();
  if (!/^sess-\S+$/.test(token)) {
    feedback('请只填写 sess- 开头的会话凭证，可带 Bearer 前缀。', true);
    el('token').focus();
    return;
  }
  if (!/^org-\S+$/.test(org)) {
    feedback('请填写 org- 开头的组织 ID。', true);
    el('org').focus();
    return;
  }
  resetFields();
  request('save', () => submitSession(token, org));
});
for (const name of ['token', 'org']) {
  el(name).addEventListener('input', () => feedback());
  el(name).addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    if (name === 'token' && !el('org').value) el('org').focus();
    else el('save').click();
  });
}
el('clear').addEventListener('click', () => {
  resetFields();
  request('clear', () => chrome.runtime.sendMessage({type: 'balance:clear'}));
});
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (sender.id !== chrome.runtime.id || sender.tab || msg?.type !== 'balance:update' || !validState(msg.state)) return;
  ++revision;
  if (current && current.hasSession !== msg.state.hasSession) feedback();
  render(msg.state);
});
window.addEventListener('pagehide', resetFields);
request('get', () => chrome.runtime.sendMessage({type: 'balance:get'}));
