'use strict';

const sites = new Map([
  ['chatgpt', 'https://chatgpt.com/'],
  ['deepseek', 'https://chat.deepseek.com/']
]);

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    for (const [id, home] of sites) {
      chrome.contextMenus.create({
        id,
        title: '在新标签页打开新聊天',
        contexts: ['page', 'link', 'image', 'selection'],
        documentUrlPatterns: [home + '*']
      });
    }
  });
});

// 只根据菜单标识选择固定首页，不读取原对话地址、链接地址或选中文字。
function openNewChat(info, tab) {
  const url = sites.get(info.menuItemId);
  if (!url) return;
  const placement = tab ? { windowId: tab.windowId, index: tab.index + 1 } : {};
  return chrome.tabs.create({ url, active: false, ...placement });
}

chrome.contextMenus.onClicked.addListener(openNewChat);
