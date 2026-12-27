// 网页用量组件。由清单限制在 chatgpt.com 顶层页面，使用独立的内容脚本环境。
(() => {
  'use strict';
  if (window !== window.top) return;

  const sidebar = '#app-shell-sidebar,aside,nav,[role="navigation"],[data-sidebar-root]';
  const usage = ['用量', '使用量', 'Usage'].map(name => 'button[aria-label="' + name + '" i]').join(',');
  const center = 'svg[data-no-autosize][viewBox="0 0 28 28"]';
  const label = 'text[data-ncn-quota]';
  const excluded = 'article,[data-message-id],[role="dialog"],[role="menu"],[contenteditable="true"],[data-message-author-role]';
  const active = new Map();
  let previousPlan = null;

  // 完整匹配用量按钮的辅助说明。只接受明确的“剩余”，不用弧长推算。
  const zh = /^(每周|每週|本周|本週|5\s*[个個]?\s*小[时時])\s*(?:使用量|用量|限[额額]|[额額]度|上限)\s*[：:·•，,\-]?\s*(?:剩[余餘]|[还還]剩)\s*(\d{1,3}(?:\.\d+)?)\s*[%％]$/u;
  const en = /^(weekly|5[ -]?(?:h|hours?)) (?:usage|limit|quota)\s*[:·•,\-]?\s*(\d{1,3}(?:\.\d+)?)\s*% (?:remaining|left)$/i;
  function readPeriods(raw) {
    if (!raw || raw.length > 256) return null;
    const parts = raw.trim().replace(/\s*[\r\n]+\s*/gu,'；').replace(/\s+/gu, ' ').replace(/[.。]$/u, '')
      .split(/(?:[。;；]\s*|\.\s+|[，,·•]\s*(?=每|本|5|weekly))/iu);
    if (parts.length > 2) return null;
    const periods = new Map();
    for (const part of parts) {
      const match = zh.exec(part.trim()) || en.exec(part.trim());
      if (!match) return null;
      const key = match[1][0] === '5' ? 'five' : 'week';
      const value = Number(match[2]);
      if (!Number.isFinite(value) || value > 100 ||
          (periods.has(key) && periods.get(key) !== value)) return null;
      periods.set(key, value);
    }
    return periods;
  }

  function planPeriod(text) {
    const plan = (text || '').trim().replace(/^ChatGPT[ _-]+/i, '');
    if (/^Plus$/i.test(plan)) return 'five';
    if (/^Pro(?:[ _-]?(?:Lite|Max|100|200|500))?$/i.test(plan)) return 'week';
    return null;
  }

  // 只有双周期才查看紧邻圆环的套餐副标题，不查看聊天、账户名或输入框。
  function preferred(button) {
    const choices = new Set();
    function note(hint) {
      const key = planPeriod(hint);
      if (key) choices.add(key);
    }
    note(button.getAttribute('data-plan-type'));
    note(button.getAttribute('data-plan'));
    const row = button.parentElement?.parentElement;
    if (row && row.closest(sidebar)) {
      for (const sub of row.querySelectorAll('span.truncate.text-xs.text-secondary, [data-plan-type]')) {
        if (sub.hasAttribute('data-plan-type')) note(sub.getAttribute('data-plan-type'));
        else if (!sub.childElementCount) note(sub.textContent);
      }
    }
    if (choices.size > 1) return null;
    return choices.values().next().value;
  }

  function target(button) {
    if (!button.closest(sidebar) || button.closest(excluded) || button.disabled ||
        button.getAttribute('aria-disabled') === 'true') return null;
    const periods = readPeriods(button.getAttribute('aria-description'));
    if (!periods) return null;
    let period = periods.keys().next().value;
    let plan = null;
    if (periods.size === 2) {
      const hint = preferred(button);
      if (hint === null) return null;
      // 收起时资料副标题会卸载。只在同一个侧栏连续显示双周期时沿用刚才的明确套餐。
      const shell = button.closest('#app-shell-sidebar');
      const folded = shell && button.closest('nav');
      if (shell && hint) plan = {shell,period:hint};
      else if (folded && previousPlan?.shell === shell) plan = previousPlan;
      period = hint || plan?.period || 'week';
    }
    const svg = button.querySelector(center);
    if (!svg || !svg.closest('[data-transition-phase]') || !svg.parentElement) return null;
    const diamond = Array.from(svg.children).find(child =>
      child.localName === 'g' && /^translate\(\s*8[,\s]+8\s*\)$/.test(child.getAttribute('transform') || ''));
    if (!diamond) return null;
    const color = getComputedStyle(button.parentElement).color;
    return {svg,diamond,period,plan,color,text:String(Math.round(periods.get(period)))};
  }

  function render({svg,diamond,period,color,text}) {
    let node = active.get(svg);
    if (!node || node.parentNode !== svg) {
      node = svg.querySelector(':scope > ' + label);
      if (!node) {
        node = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        node.setAttribute('aria-hidden','true');
        node.setAttribute('x','14');
        node.setAttribute('y','14');
        node.setAttribute('lengthAdjust','spacingAndGlyphs');
      }
    }
    if (node.textContent !== text) {
      node.textContent = text;
      node.style.fontSize = ['','15px','14px','11.5px'][text.length];
      if (text.length === 1) node.removeAttribute('textLength');
      else node.setAttribute('textLength',text.length === 3 ? '17.2' : '15.4');
    }
    if (node.style.fill !== color) node.style.fill = color;
    if (node.getAttribute('data-ncn-quota') !== period) node.setAttribute('data-ncn-quota',period);
    if (node.nextElementSibling !== diamond) svg.insertBefore(node,diamond);
    active.set(svg,node);
  }

  function clear() {
    for (const node of active.values()) node.remove();
    active.clear();
  }
  let frame = 0;
  function refresh() {
    frame = 0;
    if (document.hidden) return;
    const targets = [];
    for (const button of document.querySelectorAll(usage)) {
      const item = target(button);
      if (item) targets.push(item);
    }
    for (const [svg,node] of active) {
      if (!targets.some(item => item.svg === svg)) {
        node.remove();
        active.delete(svg);
      }
    }
    previousPlan = targets.find(item => item.plan)?.plan || null;
    for (const item of targets) render(item);
  }
  function schedule() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(refresh);
  }
  // 响应按钮的新增、替换和描述更新。普通消息流的文字变化不触发扫描。
  const planSelector = 'span.truncate.text-xs.text-secondary,[data-plan-type]';
  const relevant = usage + ',' + center + ',' + planSelector;
  const observer = new MutationObserver(records => {
    if (document.hidden || frame) return;
    for (const record of records) {
      const t = record.target;
      if (record.type === 'attributes') {
        if (record.attributeName === 'transform') {
          if (t.localName === 'g' && t.parentElement?.matches(center) && t.closest(usage)) return schedule();
        } else if ((record.attributeName === 'data-plan-type' && t.closest(sidebar)) ||
                   t.matches(usage) || t.matches(planSelector) || t.closest(usage) ||
                   (t.localName === 'button' && t.querySelector(label)) ||
                   (record.attributeName === 'data-transition-phase' && t.querySelector(usage))) {
          return schedule();
        }
        continue;
      }
      if (record.type === 'characterData') {
        if (t.parentElement?.matches(planSelector)) return schedule();
        continue;
      }
      if (t.matches?.(planSelector) || t.closest?.(usage)) return schedule();
      if (t.closest?.('article,[data-message-id],[contenteditable="true"]')) continue;
      for (const group of [record.addedNodes,record.removedNodes]) {
        for (const n of group) {
          if (n.nodeType === 1 && (n.matches(relevant) || n.querySelector(relevant))) return schedule();
        }
      }
    }
  });
  const theme = new MutationObserver(schedule);
  function observe() {
    observer.observe(document.documentElement, {subtree:true,childList:true,characterData:true,
      attributes:true,attributeFilter:['aria-label','aria-description','aria-disabled','disabled',
        'data-plan-type','data-plan','data-transition-phase','viewBox','data-no-autosize','transform']});
    for (const node of [document.documentElement,document.body]) {
      if (node) theme.observe(node,{attributes:true,attributeFilter:['class','data-theme','style']});
    }
    refresh();
  }
  function suspend() {
    observer.disconnect();
    theme.disconnect();
    cancelAnimationFrame(frame);
    frame = 0;
    if (!previousPlan?.shell.isConnected) previousPlan = null;
    clear();
  }
  function resume() {
    if (document.hidden) suspend();
    else observe();
  }
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('pagehide',() => { previousPlan = null; suspend(); });
  window.addEventListener('pageshow',resume);
  resume();
})();
