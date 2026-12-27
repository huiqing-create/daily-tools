'use strict';

// 只接受本扩展顶层页面的固定指令，目的地址由浏览器提供的来源决定。
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message !== 'open-new-chat' || sender.id !== chrome.runtime.id ||
      !sender.tab || sender.frameId !== 0) return;
  if (sender.origin !== 'https://chatgpt.com' && sender.origin !== 'https://chat.deepseek.com') return;

  chrome.tabs.create({
    url: sender.origin + '/',
    windowId: sender.tab.windowId,
    index: sender.tab.index + 1,
    active: false
  });
});
