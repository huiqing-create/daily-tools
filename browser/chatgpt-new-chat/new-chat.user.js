// ==UserScript==
// @name         ChatGPT 新聊天右键链接
// @namespace    local.chatgpt.new-chat-link
// @version      1.2.0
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
  const home = deepSeek ? 'https://chat.deepseek.com/' : 'https://chatgpt.com/';
  const excluded = [
    'a[href]', 'article', '[role="dialog"]', '[role="menu"]', '[role="listitem"]',
    '[contenteditable="true"]', '.ds-markdown', '.ds-message', '[data-message-id]',
    '[data-app-action-sidebar-project-id]', '[data-sidebar-project-container-id]',
    '[data-testid^="project-"]', '[aria-disabled="true"]', ':disabled'
  ].join(',');
  const sidebar = [
    'nav', 'aside', 'header', '[role="navigation"]', '[data-sidebar-root]',
    '[data-testid="sidebar"]', '#sidebar', '#stage-slideover-sidebar', '.sidebar-item'
  ].join(',');
  const chatAction = '[data-initial-home-action="new-chat"],[data-testid="create-new-chat-button"],[data-testid="new-chat-button"]';

  function isNewChatLabel(label) {
    if (!label) return false;
    const title = label.replace(/\s+/g, '').replace(/[（(]?(?:Ctrl|⌘|Cmd)\+?(?:Shift\+?|⇧)?[OJ][)）]?$/i, '');
    return /^(?:(?:开启|開啟|开始|開始)?新(?:建)?(?:聊天|对话|對話)|(?:start)?new(?:chat|conversation))$/i.test(title);
  }

  function isNewChat(button) {
    if (!deepSeek) {
      if (button.matches(chatAction)) return true;
      if (!button.closest(sidebar) || button.closest('section')) return false;
    }
    const label = button.getAttribute('aria-label') || button.title || button.textContent;
    if (isNewChatLabel(label)) return true;
    // DeepSeek 折叠侧栏时只有图标，避免把相邻的搜索按钮识别成新对话。
    if (!deepSeek || label.trim() || !button.matches('.ds-button--icon,.ds-icon-button')) return false;
    const path = button.querySelector('.ds-icon svg path')?.getAttribute('d');
    return path?.startsWith('M8 0.599609C3.91309') && path.includes('H11.0605V7.34961');
  }

  function prepare(event) {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest(deepSeek
      ? 'button,[role="button"],div[tabindex="0"]'
      : 'button,[role="button"],' + chatAction);
    if (!button || button.closest(excluded) ||
        button.querySelector('a,button,input,textarea,[role="button"]') || !isNewChat(button)) return;

    // 让原有的图标和文字成为链接内容，保留按钮自身及其键盘操作。
    const link = document.createElement('a');
    link.href = home;
    link.tabIndex = -1;
    const style = getComputedStyle(button);
    Object.assign(link.style, {
      display: 'flex', alignItems: 'inherit', justifyContent: 'inherit', gap: 'inherit',
      color: 'inherit', textDecoration: 'none', font: 'inherit', cursor: 'pointer',
      boxSizing: 'border-box', minWidth: '0', flex: '1 1 auto', alignSelf: 'stretch',
      padding: style.padding,
      margin: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft]
        .map(value => -parseFloat(value) + 'px').join(' ')
    });
    link.style.setProperty('pointer-events', 'auto', 'important');
    link.addEventListener('click', click => {
      if (click.ctrlKey || click.metaKey || click.shiftKey || click.altKey) {
        click.stopPropagation();
      } else {
        // 普通点击交给原按钮处理，避免额外跳转。
        click.preventDefault();
      }
    });
    link.append(...button.childNodes);
    if (!link.hasChildNodes()) link.textContent = button.getAttribute('aria-label') || button.title || 'New chat';
    button.append(link);
  }

  document.addEventListener('pointerover', prepare, true);
  document.addEventListener('focusin', prepare, true);
})();
