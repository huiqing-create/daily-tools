# 新聊天右键助手

在 ChatGPT 网页版右键点击侧栏的“新聊天”，选择“在新标签页中打开链接”。当前对话会留在原标签页。侧栏折叠时，也可以右键点击新聊天图标。

## 安装

下面两种方式任选一种，避免重复启用。

### Chrome 或 Edge 扩展 · 1.0.1

1. [下载 ZIP](downloads/chatgpt-new-chat-1.0.1.zip?raw=1) 并解压到长期保留的文件夹。已克隆仓库时，可直接使用 [extension](extension/) 文件夹。
2. 打开 `chrome://extensions/` 或 `edge://extensions/`，开启开发者模式。
3. 点击“加载已解压的扩展程序”，选择包含 `manifest.json` 的文件夹。
4. 刷新已经打开的 ChatGPT 页面。点击扩展图标可以查看使用说明。

### 油猴脚本 · 1.0.0

打开 [new-chat.user.js](new-chat.user.js)，复制全部代码，包括开头的脚本信息。在 Tampermonkey 中新建脚本，替换默认内容，保存后刷新 ChatGPT。

## 操作

| 操作 | 效果 |
| --- | --- |
| 右键 | 显示浏览器原生链接菜单 |
| 中键、Ctrl + 左键或 ⌘ + 左键 | 在新标签页打开 ChatGPT 首页 |
| 普通左键 | 触发网页原有的新聊天操作 |

仅处理 `chatgpt.com` 的全局新聊天入口。新标签页前往站点首页，不携带原对话或项目上下文。若网站更新后按钮无法识别，可检查 [content.js](extension/content.js) 中的按钮匹配规则。

## 源码和打包

[extension](extension/) 内的文件可以直接加载。修改后，在本工具目录运行以下命令，按实际版本号命名输出文件。

```sh
python -m zipfile -c downloads/chatgpt-new-chat-1.0.1.zip extension/manifest.json extension/content.js extension/guide.html extension/icons
```

油猴脚本与扩展共用相同的核心逻辑，更新时需同步两份文件。现有 1.0.1 安装包的 SHA-256 为 `a380b434c4eff4a7fae963aad0ae5e205691efc4aaff8fcf24ee455313008b84`。重新打包时文件时间等信息可能改变哈希值。
