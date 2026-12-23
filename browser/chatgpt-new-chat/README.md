# 新聊天右键助手

右键点击下方入口，选择“在新标签页中打开链接”，原对话会留在当前标签页。

| 网站 | 展开侧栏 | 折叠侧栏 |
| --- | --- | --- |
| [ChatGPT](https://chatgpt.com/) | 新聊天 | 新聊天图标 |
| [DeepSeek](https://chat.deepseek.com/) | 开启新对话 | 左上角搜索旁的气泡加号 |

## 安装

下面两种方式任选一种，避免重复启用。

### Chrome 或 Edge 扩展 · 1.1.0

1. [下载 ZIP](downloads/chatgpt-new-chat-1.1.0.zip?raw=1) 并解压到长期保留的文件夹。已克隆仓库时，可直接使用 [extension](extension/) 文件夹。
2. 打开 `chrome://extensions/` 或 `edge://extensions/`，开启开发者模式。
3. 点击“加载已解压的扩展程序”，选择包含 `manifest.json` 的文件夹。
4. 刷新已打开的 ChatGPT 和 DeepSeek 页面。点击扩展图标可以查看使用说明。

从旧版升级时，把新版解压到原扩展文件夹，确认 `manifest.json` 在原位置。在扩展管理页点击本扩展的“重新加载”，按浏览器提示允许访问 `chat.deepseek.com`，再刷新网页。

### 油猴脚本 · 1.1.0

[安装或更新油猴脚本](https://raw.githubusercontent.com/huiqing-create/daily-tools/main/browser/chatgpt-new-chat/new-chat.user.js)。如果没有出现安装页，可复制[脚本源码](new-chat.user.js)，包括开头的脚本信息，在 Tampermonkey 中替换原脚本内容，保存后刷新网页。为便于原地升级，脚本沿用了原名称“ChatGPT 新聊天右键链接”。

## 操作

| 操作 | 效果 |
| --- | --- |
| 右键 | 显示浏览器原生链接菜单 |
| 中键、Ctrl + 左键或 ⌘ + 左键 | 在新标签页打开当前网站的聊天首页 |
| 普通左键 | 触发网页原有的新聊天操作 |

仅在 `chatgpt.com` 和 `chat.deepseek.com` 处理全局新对话入口。链接不携带原对话编号或项目上下文。DeepSeek 折叠图标没有文字标签，如果网站更换图标导致识别失败，可以展开侧栏右键点击“开启新对话”。

## 源码和打包

[extension](extension/) 内的文件可以直接加载。修改后，在本工具目录运行以下命令，按实际版本号命名输出文件。

```sh
python -m zipfile -c downloads/chatgpt-new-chat-1.1.0.zip extension/manifest.json extension/content.js extension/guide.html extension/icons
```

油猴脚本与扩展共用相同的核心逻辑，更新时需同步两份文件。1.1.0 安装包的 SHA-256 为 `884b8db775ed86f633dbe302f0bf5d4e4ee06e3541a51c712a343b969c4d1f77`。重新打包时文件时间等信息可能改变哈希值。

旧版下载 · [1.0.1（仅 ChatGPT）](downloads/chatgpt-new-chat-1.0.1.zip?raw=1)
