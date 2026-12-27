# 日常小工具

按使用环境查找工具。每个目录都包含源码、使用说明和对应版本的下载包。

| 使用环境 | 工具 | 功能 | 最新下载 |
| --- | --- | --- | --- |
| Edge、Chrome | [双站新聊天](browser/chatgpt-new-chat/) | ChatGPT 和 DeepSeek 新聊天的原生右键菜单，在 ChatGPT 网页显示剩余额度 | [3.1.0 · ZIP](https://github.com/huiqing-create/daily-tools/raw/refs/heads/main/browser/chatgpt-new-chat/downloads/new-chat-native-3.1.0.zip) |
| Windows x64 | [QuotaRing](windows/quota-ring/) | 在 ChatGPT 桌面版的 Codex 侧栏圆环显示剩余额度，支持登录后自动待命 | [1.1 · ZIP](https://github.com/huiqing-create/daily-tools/raw/refs/heads/main/windows/quota-ring/downloads/QuotaRing-1.1-Windows.zip) |

两款工具可以独立使用。网页端只需安装浏览器扩展，桌面端只需运行 QuotaRing。它们根据各自界面已提供的用量数据，在原生圆环中显示整数。例如，**91** 表示所选周期还剩 91%。

## 安装与更新

- **浏览器**　[安装和升级步骤](browser/chatgpt-new-chat/README.md#安装与更新) · [旧版告警记录](browser/chatgpt-new-chat/README.md#旧版告警记录)
- **Windows**　[使用和自动待命](windows/quota-ring/README.md#开始使用) · [卸载](windows/quota-ring/README.md#卸载)

下载时请核对各工具说明中的 SHA-256。若浏览器或系统报告风险，请停止安装并保留拦截提示。

## 目录约定

`browser/` 存放浏览器工具，`windows/` 存放 Windows 桌面工具。每个工具使用独立子目录，`README.md` 记录安装、更新和卸载方法，`downloads/` 存放当前发布包。
