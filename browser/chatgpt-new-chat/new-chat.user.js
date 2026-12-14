// ==UserScript==
// @name         ChatGPT 新聊天右键链接
// @namespace    local.chatgpt.new-chat-link
// @version      1.0.0
// @description  右键新聊天时显示浏览器原生链接菜单，支持中键和 Ctrl 点击。
// @match        https://chatgpt.com/*
// @run-at       document-start
// @noframes
// @grant        none
// @license      MIT
// ==/UserScript==

(() => {
  'use strict';

  const globalAction = '[data-initial-home-action="new-chat"], [data-testid="create-new-chat-button"], [data-testid="new-chat-button"]';
  const navigation = 'nav, aside, header, [role="navigation"], [data-sidebar-root], [data-testid="sidebar"], #sidebar, #stage-slideover-sidebar';
  const excluded = 'a[href], [data-app-action-sidebar-project-id], [data-sidebar-project-container-id], [data-testid^="project-"], [role="dialog"], [role="menu"], article';
  const newChat = /^(?:新聊天|新对话|新建聊天|新建对话|新對話|新增聊天|new chat)(?:\s*[（(]?(?:ctrl|cmd|⌘)\s*\+?\s*(?:shift|⇧)\s*\+?\s*o[）)]?)?$/i;

  function isGlobalAction(button) {
    if (button.closest(excluded) || button.matches(':disabled, [aria-disabled="true"]')) return false;
    if (button.matches(globalAction)) return true;
    if (button.closest('section') || !(button.closest(navigation) || button.matches('.sidebar-item'))) return false;
    const name = button.getAttribute('aria-label') || button.getAttribute('title') || button.textContent;
    return newChat.test(name.trim());
  }

  function prepare(event) {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest('button, [role="button"]');
    if (!button || !isGlobalAction(button) || button.querySelector('a[href]')) return;

    // 保留网页原按钮及其事件，只在按钮范围内铺一层透明的真实链接。
    const link = document.createElement('a');
    link.href = 'https://chatgpt.com/';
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
