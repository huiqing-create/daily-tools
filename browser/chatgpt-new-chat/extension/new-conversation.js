(() => {
  'use strict';

  const isDeepSeek = location.origin === 'https://chat.deepseek.com';
  if (!isDeepSeek && location.origin !== 'https://chatgpt.com') return;
  const home = isDeepSeek ? 'https://chat.deepseek.com/' : 'https://chatgpt.com/';
  const ignored = [
    'a[href]', ':disabled', '[aria-disabled="true"]', '[contenteditable="true"]',
    'article', '[role="dialog"]', '[role="menu"]', '[role="listitem"]',
    '[data-app-action-sidebar-project-id]', '[data-sidebar-project-container-id]',
    '[data-testid^="project-"]', '[data-message-id]', '.ds-markdown', '.ds-message'
  ].join(',');
  const chatAction = '[data-initial-home-action="new-chat"],[data-testid="create-new-chat-button"],[data-testid="new-chat-button"]';
  const navigation = 'nav,aside,header,[role="navigation"],[data-sidebar-root],[data-testid="sidebar"],#sidebar,#stage-slideover-sidebar,.sidebar-item';

  function newChatControl(target) {
    if (!(target instanceof Element) || target.closest(ignored)) return null;
    const control = target.closest(isDeepSeek
      ? 'button,[role="button"],div[tabindex="0"]'
      : 'button,[role="button"],' + chatAction);
    if (!control || control.querySelector('a[href],button,[role="button"],input,textarea')) return null;
    if (!isDeepSeek) {
      if (control.matches(chatAction)) return control;
      if (!control.closest(navigation) || control.closest('section')) return null;
    }

    const label = control.getAttribute('aria-label') || control.title || control.textContent;
    const name = label.replace(/\s+/g, '').replace(/[（(]?(?:ctrl|cmd|⌘)\+?(?:shift\+?|⇧)?[oj][）)]?$/i, '');
    if (/^(?:新聊天|新建聊天|新增聊天|新對話|新对话|開啟新對話|开启新对话|新建对话|新建對話|开始新对话|(?:start)?new(?:chat|conversation))$/i.test(name)) {
      return control;
    }
    // DeepSeek 折叠时的加号气泡没有文字，单独核对图标，避免选到搜索按钮。
    if (isDeepSeek && !name && control.matches('.ds-button--icon,.ds-icon-button')) {
      const path = control.querySelector('.ds-icon svg path')?.getAttribute('d');
      if (path?.startsWith('M8 0.599609C3.91309') && path.includes('H11.0605V7.34961')) return control;
    }
    return null;
  }

  // 仅在生成右键菜单时建立真实的父链接。原按钮仍保留自己的样式和事件。
  window.addEventListener('contextmenu', event => {
    if (!event.isTrusted) return;
    const button = newChatControl(event.target);
    if (!button) return;

    const link = document.createElement('a');
    link.href = home;
    link.tabIndex = -1;
    link.style.cssText = 'display:contents;color:inherit;text-decoration:none';
    button.before(link);
    if (link.moveBefore) link.moveBefore(button, null);
    else link.append(button);
    event.stopPropagation();
    // 原生菜单已取得链接后，立即恢复页面原来的层级。
    setTimeout(() => {
      if (link.parentNode && button.parentNode === link) {
        if (link.parentNode.moveBefore) link.parentNode.moveBefore(button, link);
        else link.before(button);
      }
      link.remove();
    }, 0);
  }, true);

  // 中键不启动自动滚动。普通左键、键盘和所有其他按钮保持网页原行为。
  window.addEventListener('mousedown', event => {
    if (event.button === 1 && newChatControl(event.target)) event.preventDefault();
  }, true);

  function openTab(event) {
    if (!event.isTrusted || !newChatControl(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    chrome.runtime.sendMessage('open-new-chat');
  }

  window.addEventListener('auxclick', event => {
    if (event.button === 1) openTab(event);
  }, true);
  window.addEventListener('click', event => {
    if (event.button === 0 && (event.ctrlKey || event.metaKey)) openTab(event);
  }, true);
})();
