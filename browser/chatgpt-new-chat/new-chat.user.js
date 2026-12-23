// ==UserScript==
// @name         ChatGPT 新聊天右键链接
// @namespace    local.chatgpt.new-chat-link
// @version      1.1.0
// @description  在 ChatGPT 和 DeepSeek 网页版右键打开新对话，支持中键和 Ctrl 点击。
// @match        https://chatgpt.com/*
// @match        https://chat.deepseek.com/*
// @run-at       document-start
// @noframes
// @grant        none
// @license      MIT
// ==/UserScript==

(() => {
  'use strict';

  const deepSeek = location.origin === 'https://chat.deepseek.com';
  if (!deepSeek && location.origin !== 'https://chatgpt.com') return;

  const controls = deepSeek
    ? 'button, [role="button"], div[tabindex="0"]'
    : 'button, [role="button"]';
  const globalAction = '[data-initial-home-action="new-chat"], [data-testid="create-new-chat-button"], [data-testid="new-chat-button"]';
  const navigation = 'nav, aside, header, [role="navigation"], [data-sidebar-root], [data-testid="sidebar"], #sidebar, #stage-slideover-sidebar';
  const excluded = 'a[href], [data-app-action-sidebar-project-id], [data-sidebar-project-container-id], [data-testid^="project-"], [role="dialog"], [role="menu"], article';
  const newChat = /^(?:新聊天|新对话|新建聊天|新建对话|新對話|新增聊天|new chat)(?:\s*[（(]?(?:ctrl|cmd|⌘)\s*\+?\s*(?:shift|⇧)\s*\+?\s*o[）)]?)?$/i;

  function isChatGPTAction(button) {
    if (button.matches(globalAction)) return true;
    if (button.closest('section') || !(button.closest(navigation) || button.matches('.sidebar-item'))) return false;
    const name = button.getAttribute('aria-label') || button.getAttribute('title') || button.textContent;
    return newChat.test(name.trim());
  }

  const deepSeekLabel = /^(?:开启新对话|開啟新對話|新对话|新對話|新建对话|新聊天|new chat|start new chat|new conversation)(?:\s*[（(]?(?:ctrl|cmd|⌘)\s*\+?\s*j[）)]?)?$/i;

  function isDeepSeekAction(button) {
    if (button.closest('.ds-message, .ds-markdown, [contenteditable="true"], [role="listitem"]')) return false;
    if (button.matches(globalAction)) return true;

    // 展开时，文字和图标都在可聚焦的容器内。只检查控件本身，避免匹配外层面板。
    const name = button.getAttribute('aria-label') || button.getAttribute('title');
    if (name && deepSeekLabel.test(name.trim())) return true;
    const label = button.querySelector(':scope > span');
    if (label && deepSeekLabel.test(label.textContent.trim()) && button.querySelector(':scope > .ds-icon')) return true;
    if (button.matches('button, [role="button"]') && deepSeekLabel.test(button.textContent.trim())) return true;

    // 折叠时，三个按钮样式相同且没有文字。用对话气泡与加号的路径特征识别，
    // 不依赖易变的类名或按钮顺序，避免误改搜索和折叠按钮。
    if (name || !button.matches('.ds-button--icon, .ds-icon-button')) return false;
    const path = button.querySelector('.ds-icon svg path')?.getAttribute('d') || '';
    return path.startsWith('M8 0.599609C3.91309') && path.includes('H11.0605V7.34961');
  }

  function prepare(event) {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest(controls);
    if (!button || button.closest(excluded) || button.matches(':disabled, [aria-disabled="true"]')) return;
    if (!(deepSeek ? isDeepSeekAction(button) : isChatGPTAction(button))) return;
    if (button.querySelector('a[href]')) return;

    // 保留网页原按钮及其事件，只在按钮范围内铺一层透明的真实链接。
    const link = document.createElement('a');
    link.href = location.origin + '/';
    link.referrerPolicy = 'no-referrer';
    link.tabIndex = -1;
    link.draggable = false;
    link.setAttribute('aria-hidden', 'true');
    if (getComputedStyle(button).position === 'static') button.style.position = 'relative';
    link.style.cssText = [
      'position:absolute', 'inset:0', 'z-index:10', 'display:block',
      'width:auto', 'height:auto', 'min-width:0', 'min-height:0',
      'margin:0', 'padding:0', 'border:0', 'border-radius:inherit',
      'pointer-events:auto', 'opacity:0', 'cursor:pointer'
    ].map(rule => rule + ' !important').join(';');

    // 只拦截传播，浏览器仍能对真实链接执行右键、中键及组合键的默认动作。
    for (const type of ['contextmenu', 'auxclick']) {
      link.addEventListener(type, e => e.stopPropagation());
    }
    link.addEventListener('click', e => {
      e.stopPropagation();
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      button.click();
    });
    button.append(link);
  }

  // 按需处理，切换对话或折叠侧栏后生成的新按钮也能识别。
  document.addEventListener('pointerover', prepare, true);
  document.addEventListener('focusin', prepare, true);
})();
