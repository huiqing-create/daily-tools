# 新聊天右键助手 2.0.0

在 ChatGPT 或 DeepSeek 页面右键点击“新聊天”“开启新对话”或页面空白处，选择 **在新标签页打开新聊天**。同一网站的首页会在右侧后台标签页打开，原对话留在当前页。如果网页自己接管了右键菜单，请换到空白处右键。

> **旧版提醒**　Microsoft Defender 曾拦截 1.1.0 和 1.2.0 的 content.js，具体原因尚未确认。请停用这两个版本及使用相同代码的油猴脚本，保留系统隔离。主分支保留的 1.0.1 仅供存档。

## 安装或升级

1. 如果使用过旧版，先移除旧扩展、停用旧油猴脚本，刷新已经打开的聊天页面。
2. [下载 2.0.0 ZIP](downloads/chatgpt-new-chat-2.0.0.zip?raw=1)，解压到一个新的、长期保留的文件夹。已克隆仓库时，可以直接使用本版本的 [extension](extension/) 目录。
3. 在 Chrome 打开 chrome://extensions/，或在 Edge 打开 edge://extensions/。开启开发者模式，选择“加载已解压的扩展程序”，选中含 manifest.json 的目录。
4. 在 [ChatGPT](https://chatgpt.com/) 或 [DeepSeek](https://chat.deepseek.com/) 页面右键，使用新菜单项。浏览器工具栏的扩展弹窗也提供两个网站的首页链接。

## 版本变化与权限

- 2.0.0 使用浏览器扩展的 contextMenus 接口。菜单出现在浏览器的扩展菜单区域，位置由浏览器决定。网站原有按钮的左键、中键和组合键行为都由网站决定。
- 扩展只申请右键菜单权限，不向网页注入代码，不读取聊天记录、选中文字或网页链接。两个菜单按网站分别匹配，打开目标固定为对应网站的 HTTPS 首页。
- 本版仅提供独立扩展。旧版油猴脚本已停止分发。

## 源码与校验

[菜单逻辑](extension/menu.js) · [权限清单](extension/manifest.json) · [打包脚本](build.py)

在本目录运行 python build.py 即可生成 ZIP 并逐项校验包内文件。打包脚本不会被包含在扩展中。

2.0.0 发布包 SHA-256 为 7f8e33b53f27da12c9b09bb0877ae5195729ff8e0143bddbcadc67022bdc13aa。
