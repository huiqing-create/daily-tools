'use strict';

const el = id => document.getElementById(id);
const money = new Intl.NumberFormat('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const clock = new Intl.DateTimeFormat('zh-CN', {hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit'});
const messages = {
  session: '请在「余额配置」中填写 Platform 会话和组织 ID。',
  expiredSession: 'Platform 会话已失效，请重新登录后在「余额配置」中更新会话。',
  forbidden: '当前会话无权读取赠金余额，请在「余额配置」中检查账号和组织。',
  schema: '无法识别 Platform 返回的赠金余额，请在「余额配置」中检查会话和组织 ID。',
  organization: '接口返回的组织 ID 与配置不同，已停止查询。请在「余额配置」中核对组织。',
  limited: '已触发频率限制，稍后会自动重试。',
  network: '无法连接余额服务，请检查网络连接。',
  timeout: '读取超时，请稍后再刷新。',
  unavailable: '暂时读不到余额，请稍后重试。'
};
const dollars = cents => (cents < 0 ? '−' : '') + 'US$' + money.format(Math.abs(cents) / 100);
function updateTime(at) {
  const date = new Date(at);
  const today = date.toDateString() === new Date().toDateString();
  const time = clock.format(date);
  return today ? time : date.toLocaleDateString('zh-CN') + ' ' + time;
}

let last;
let timer;
let saving = false;
let edited = false;
let revision = 0;

function feedback(message, invalid = false) {
  el('feedback').hidden = !message;
  el('feedback').classList.toggle('invalid', invalid);
  el('feedback').textContent = message;
}

function schedule(state) {
  const {lastCheck,checks,next,busy} = state;
  const paused = next === 0 && !busy;
  const auto = el('auto');
  auto.textContent = paused ? '静默刷新已暂停' : busy ? '正在静默检查' :
    next > Date.now() + 11000 ? '等待自动重试' : '每 10 秒静默刷新';
  if (next > Date.now() && !busy) auto.textContent += ' · 下次 ' + updateTime(next);
  auto.title = next > 0 ? '预计下次检查 ' + updateTime(next) : '';
  el('lastCheck').textContent = lastCheck > 0 ? '最近检查 ' + updateTime(lastCheck) +
    (Number.isSafeInteger(checks) && checks > 0 ? ' · 第 ' + checks + ' 次' : '') : '';
}

function render(state) {
  last = state;
  clearTimeout(timer);
  const {cents, at, error, busy, stale, enabled, thresholdCents, quota, source, hasSession} = state;
  const paused = state.next === 0 && !busy;
  // 仅临时故障可保留本次会话的读数，清除或失效后立即隐去金额。
  const known = hasSession && source === 'direct' && Number.isSafeInteger(cents) && at > 0 &&
    (!error || ['timeout', 'limited', 'network'].includes(error));
  const remaining = at + 90000 - Date.now();
  const cached = known && (stale || !!error || remaining <= 0);
  const low = known && !cached && enabled && cents < thresholdCents;
  const amount = known ? dollars(cents) : '—';
  el('balance').classList.toggle('cached', cached);
  el('balance').classList.toggle('low', low);
  el('amount').textContent = amount;
  el('amount').classList.toggle('long', amount.length > 12);
  el('amount').classList.toggle('wide', amount.length > 18);
  el('updated').title = known ? '上次成功读取于 ' + new Date(at).toLocaleString('zh-CN') : '';
  el('updated').textContent = known ? (cached ? '上次缓存 ' : '更新于 ') + updateTime(at) :
    busy ? '正在读取余额…' : '暂无余额数据';
  el('refresh').disabled = busy || paused;
  el('refresh').title = paused ? '请先检查「余额配置」' : '';
  el('refresh').setAttribute('aria-busy', String(busy));
  el('refresh').querySelector('span').textContent = busy ? '刷新中' : '刷新';
  let warning = (error && (Object.hasOwn(messages, error) ? messages[error] : messages.unavailable)) ||
    (cached && !busy && (paused ? '余额缓存已过期。' : '余额缓存已过期，请刷新。')) ||
    (low && '余额已低于设定的 ' + dollars(thresholdCents) + '。') || '';
  if (paused && !warning.includes('余额配置')) warning += '请检查「余额配置」。';
  el('status').hidden = !warning;
  el('status').textContent = warning;
  schedule(state);

  const value = quota?.value;
  const valid = ['week', 'five'].includes(quota?.period) && Number.isFinite(value) && value >= 0 && value <= 100;
  el('period').textContent = valid ? (quota.period === 'week' ? '每周剩余' : '5 小时剩余') : '打开 ChatGPT 侧栏可读取额度';
  el('quota').textContent = valid ? Math.round(value) + '%' : '—';
  if (!saving) {
    el('enabled').disabled = false;
    el('enabled').checked = enabled;
    el('editor').hidden = !enabled;
    if (!enabled) {
      edited = false;
      feedback('');
    }
    if (!edited && document.activeElement !== el('threshold')) el('threshold').value = (thresholdCents / 100).toFixed(2);
  }
  // 仅弹窗打开时更新显示。get 只读本地状态，实际刷新由后台统一调度。
  const interval = busy ? 1000 : 10000;
  const delay = known && !cached ? Math.min(interval, remaining + 10) : interval;
  timer = setTimeout(() => request('balance:get'), delay);
}

async function request(type, params = {}) {
  const version = ++revision;
  clearTimeout(timer);
  try {
    const state = await chrome.runtime.sendMessage({type, ...params});
    if (!state || typeof state.busy !== 'boolean') throw new Error('未收到后台状态');
    if (version === revision) render(state);
    return state;
  } catch {
    if (version === revision) {
      render({enabled: false, thresholdCents: 1000, ...last, busy: false, error: 'unavailable', quota: null});
      el('status').textContent = '无法连接扩展后台，请重试或重新打开弹窗。';
      el('enabled').disabled = true;
      el('editor').hidden = true;
    }
    return null;
  }
}
el('setup').addEventListener('click', async () => {
  const button = el('setup');
  const note = el('setupResult');
  button.disabled = true;
  try {
    const response = await chrome.runtime.sendMessage({type:'balance:configure'});
    if (!response?.ok) throw new Error();
    note.hidden = true;
  } catch {
    note.classList.add('invalid');
    note.textContent = '无法打开余额配置页，请重新打开弹窗后重试。';
    note.hidden = false;
  } finally {
    button.disabled = false;
  }
});
el('refresh').addEventListener('click', () => {
  el('refresh').disabled = true;
  request('balance:refresh');
});
el('threshold').addEventListener('input', () => {
  edited = true;
  feedback('');
});
async function save(enabled, thresholdCents) {
  if (saving) return;
  saving = true;
  el('enabled').disabled = el('save').disabled = el('threshold').disabled = true;
  const state = await request('balance:settings', {enabled, thresholdCents});
  el('save').disabled = el('threshold').disabled = saving = false;
  const ok = state && state.enabled === enabled && state.thresholdCents === thresholdCents;
  if (ok) edited = false;
  if (state) render(last || state);
  feedback(ok ? (enabled ? '已保存，低于此金额时工具栏角标会变色。' : '') : '未能保存，请重试。', !ok);
}
el('enabled').addEventListener('change', () => save(el('enabled').checked, last.thresholdCents));
el('settings').addEventListener('submit', event => {
  event.preventDefault();
  if (!el('enabled').checked) return;
  const field = el('threshold');
  const raw = field.value.trim();
  if (!/^(?:\d+|\d*\.\d{1,2})$/.test(raw) || !field.validity.valid) {
    feedback('请输入 0.01 到 999999.99 美元，最多两位小数。', true);
    field.focus();
    return;
  }
  save(true, Math.round(Number(raw) * 100));
});
chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.id === chrome.runtime.id && !sender.tab && message?.type === 'balance:update' && message.state) {
    ++revision;
    render(message.state);
  }
});
request('balance:get');
