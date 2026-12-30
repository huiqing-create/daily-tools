// 仅读取已有用量圆环中的数字。金额留在封闭的影子树中。
(() => {
  'use strict';
  if (window !== window.top || location.origin !== 'https://chatgpt.com') return;

  const usage = 'button[aria-label="用量"],button[aria-label="使用量"],button[aria-label="Usage" i]';
  const excluded = 'article,[data-message-id],[role="dialog"],[role="menu"],[contenteditable="true"],[data-message-author-role]';
  const freshFor = 90000;
  const hints = {
    session: '请在扩展的「余额配置」中填写当前 Platform 会话',
    expiredSession: '会话已失效，请在扩展的「余额配置」中更新',
    forbidden: '当前会话无权读取赠金余额，请检查余额配置',
    organization: '组织不符，请检查余额配置',
    schema: '无法识别赠金余额，请检查余额配置',
    limited: '请求过于频繁，正在等待重试',
    timeout: '余额读取超时，请稍后重试',
    network: '无法连接余额服务，请检查网络连接'
  };
  const currency = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD'});
  const clock = new Intl.DateTimeFormat('zh-CN', {month:'numeric',day:'numeric',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const chip = document.createElement('span');
  const label = document.createElement('span');
  chip.attachShadow({mode:'closed'}).append(label);
  let shell, state, previous, running = false;
  let frame = 0, removal = 0, expiry = 0, revision = 0;

  function display(compact) {
    const {cents,at,source,busy,error,enabled,thresholdCents} = state;
    const paused = state.next === 0 && !busy;
    const stale = state.stale || Date.now() - at >= freshFor;
    const ok = source === 'direct' && Number.isSafeInteger(cents) && at > 0 && !stale && !error && !paused;
    const hint = Object.hasOwn(hints, error) ? hints[error] :
      paused ? '刷新已暂停，请检查扩展的「余额配置」' :
      error ? '余额读取失败，请在扩展中重试' :
      busy ? '余额更新中' : at ? '余额已过期，请刷新' : '等待首次读取余额';
    const amount = ok ? currency.format(cents / 100) : '';
    const low = ok && enabled && cents < thresholdCents;
    const title = ['OpenAI API 赠金余额', ok ? amount : hint];
    if (ok) {
      title.push('更新于 ' + clock.format(at));
      if (busy) title.push('正在更新');
      if (low) title.push('低于提醒金额');
    }
    // 收起时只留一行。过长的数字整项收起，悬停仍显示完整金额。
    const text = ok ? (compact && amount.length > 7 ? 'API' : amount) :
      paused && !compact ? 'API 待配置' : busy ? '$···' : '$—';
    const size = compact ? 'compact' : 'wide';
    const tone = !ok ? 'muted' : low ? 'low' : 'normal';
    if (label.textContent !== text) label.textContent = text;
    if (label.title !== title.join(' · ')) {
      label.title = title.join(' · ');
      label.setAttribute('aria-label', label.title);
    }
    if (chip.dataset.ncnBalance !== size) chip.dataset.ncnBalance = size;
    if (chip.dataset.ncnTone !== tone) chip.dataset.ncnTone = tone;
  }

  // 与用量控件平级，不挪动原按钮或改变点击事件。布局未知时保持原页面。
  function mount(button) {
    if (!button || !state) return chip.remove();
    const wrap = button.parentElement;
    const row = wrap.parentElement;
    if (!row || !shell.contains(row)) return chip.remove();
    const compact = (button.closest('nav') || shell).clientWidth <= 96;
    let anchor = wrap;
    if (compact) {
      // 某些布局直接在纵向导航下放按钮，无额外包裹层。
      if (wrap.matches('nav') || wrap.children.length > 1 && getComputedStyle(wrap).flexDirection === 'column') {
        anchor = button;
      }
      const layout = getComputedStyle(anchor.parentElement);
      if (layout.display.includes('flex') && layout.flexDirection !== 'column') return chip.remove();
    } else {
      const layout = getComputedStyle(row);
      if (row.clientWidth < 190 || !layout.display.includes('flex') ||
          layout.flexDirection !== 'row' || !wrap.previousElementSibling) return chip.remove();
    }
    display(compact);
    if (chip.nextElementSibling === anchor) return;
    // 框架克隆侧栏时不会复制封闭影子树，直接替换复制出的空壳。
    const blank = anchor.previousElementSibling;
    if (blank?.matches('span[data-ncn-balance][data-ncn-tone]:empty')) blank.replaceWith(chip);
    else anchor.before(chip);
  }

  async function report(quota) {
    const key = quota ? quota.period + quota.value : null;
    if (key === previous || !running || document.hidden) return;
    previous = key;
    try { await chrome.runtime.sendMessage({type:'balance:quota', quota}); }
    catch { if (previous === key) previous = undefined; }
  }

  function render() {
    frame = 0;
    if (!running || document.hidden) return;
    let button, quota = null;
    for (const b of shell?.querySelectorAll(usage) || []) {
      if (b.closest(excluded) || b.closest('[hidden],[inert],[aria-hidden="true"]') ||
          !b.getBoundingClientRect().width || !b.getBoundingClientRect().height ||
          !b.querySelector('svg[data-no-autosize][viewBox="0 0 28 28"]')) continue;
      button = b;
      const number = b.querySelector('text[data-ncn-quota]');
      const period = number?.dataset.ncnQuota;
      if (['week','five'].includes(period) && /^(?:100|[1-9]?\d)$/.test(number.textContent)) {
        quota = {period,value:Number(number.textContent)};
        break;
      }
    }
    mount(button);
    clearTimeout(removal);
    if (quota) report(quota);
    else if (previous !== null) removal = setTimeout(() => report(null), 350);
  }

  function schedule() {
    if (running && !frame && !document.hidden) frame = requestAnimationFrame(render);
  }
  const resize = new ResizeObserver(schedule);
  const content = new MutationObserver(records => {
    for (const r of records) {
      if (r.target === chip) continue;
      if (r.target === chip.parentNode || r.target.closest?.(usage) ||
          r.target.parentElement?.matches('text[data-ncn-quota]') ||
          r.target.localName === 'button' && r.attributeName === 'aria-label') return schedule();
      for (const nodes of [r.addedNodes,r.removedNodes]) {
        for (const n of nodes) {
          if (n === chip || n.nodeType === 1 && (n.matches(usage) || n.querySelector(usage))) return schedule();
        }
      }
    }
  });
  // 只观察侧栏和其祖先的直接子节点，避免每次聊天流式输出都遍历页面。
  const structure = new MutationObserver(bind);
  function bind() {
    if (!running) return;
    const sidebar = document.getElementById('app-shell-sidebar');
    if (sidebar === shell) return;
    content.disconnect();
    resize.disconnect();
    structure.disconnect();
    shell = sidebar;
    if (shell) {
      for (let p = shell.parentElement; p; p = p.parentElement) structure.observe(p,{childList:true});
      content.observe(shell,{childList:true,subtree:true,characterData:true,
        attributes:true,attributeFilter:['aria-label','data-ncn-quota']});
      resize.observe(shell);
    } else structure.observe(document.documentElement,{childList:true,subtree:true});
    schedule();
  }

  function update(view) {
    if (!running || !view) return;
    revision++;
    state = view;
    clearTimeout(expiry);
    const left = state.at + freshFor - Date.now();
    if (!state.stale && left > 0) expiry = setTimeout(schedule,left + 10);
    schedule();
  }
  async function resume() {
    if (running || document.hidden) return;
    running = true;
    bind();
    const token = ++revision;
    try {
      const view = await chrome.runtime.sendMessage({type:'balance:get'});
      if (revision === token) update(view);
    } catch { suspend(); }
  }
  function suspend() {
    running = false;
    revision++;
    structure.disconnect();
    content.disconnect();
    resize.disconnect();
    clearTimeout(expiry);
    clearTimeout(removal);
    cancelAnimationFrame(frame);
    frame = 0;
    chip.remove();
    shell = state = undefined;
  }
  chrome.runtime.onMessage.addListener((message,sender,reply) => {
    if (sender.id === chrome.runtime.id && message?.type === 'balance:ping') reply(true);
    if (sender.id === chrome.runtime.id && message?.type === 'balance:update') update(message.state);
  });
  document.addEventListener('visibilitychange',() => document.hidden ? suspend() : resume());
  window.addEventListener('pagehide',suspend);
  window.addEventListener('pageshow',resume);
  resume();
})();
