# 双站新聊天 · 原生右键链接

[下载 3.4.2（ZIP）](https://github.com/huiqing-create/daily-tools/raw/refs/heads/main/browser/chatgpt-new-chat/downloads/new-chat-native-3.4.2.zip) · [扩展源码](extension/) · [返回工具目录](../../)

在 ChatGPT 的「新聊天」和 DeepSeek 的「开启新对话」上右键，即可使用浏览器原生链接菜单。中键、Ctrl 加左键可在右侧后台标签页打开本站首页。普通左键仍由网站处理。

**3.4.2 修复了部分有效会话被误报为「组织信息不匹配」的问题。** 当响应头只包含组织名称或别名时，扩展不再将它当作组织 ID。响应头或正文有明确的组织 ID 且与配置冲突时，仍会停止查询。与 3.4.1 相比没有新增权限。

在 ChatGPT 左下角的原生圆环内显示剩余整数。展开侧栏时数字位于账号右侧，收起时位于头像上方。保留官方外圈、点击和悬停提示。DeepSeek 只启用新对话功能。

![展开与收起侧栏的圆环预览，91 为模拟读数](assets/quota-preview.png)

## 安装与更新

1. 解压 ZIP 到长期保留的位置，找到直接包含 `manifest.json` 的 `extension` 文件夹。使用仓库源码时可直接选择 [extension](extension/)。
2. Edge 打开 `edge://extensions/`，Chrome 打开 `chrome://extensions/`。如已安装早期版本或同类脚本，先停用以免重复响应。
3. 开启开发者模式，选择「加载解压缩的扩展」，选中第 1 步的文件夹。请保留该目录。
4. 保存未发送的草稿，刷新已打开的 ChatGPT 或 DeepSeek 页面。更新原目录的文件后，可在扩展管理页选择「重新加载」。

从 3.1.0 升级时，请先查看扩展管理页列出的新权限。余额查询使用 `api.openai.com` 的访问权限，另使用 `storage` 和 `alarms` 管理配置和刷新。无需 Windows 组件或管理员密钥。旧版会话和估算余额不会沿用。

## 额度怎么读

- 只读取网页「用量」按钮公开给辅助功能的剩余百分比，按整数显示。0 表示用完。没有明确读数或同一周期的读数冲突时恢复官方图标。
- 只有一个周期时显示该周期。两个周期同时出现时，Plus 选 5 小时，Pro 选每周。收起时优先沿用同一侧栏刚识别的套餐。没有套餐提示且两个周期都存在时默认每周。可悬停查看官方说明。
- 网站更新用量后数字随之变化。无需运行桌面端。网站重构按钮或更改文字格式后可能需要适配。

## 查看 API 余额

此功能可选。只使用新聊天菜单和用量圆环时，无需配置任何凭证。

1. 点击扩展图标，选择「余额配置」。在可信的本机填写自己的会话凭证（`sess-` 开头，可带 `Bearer` 前缀）和对应组织 ID（`org-` 开头）。只填写这两个值，不要粘贴整个命令。
2. 点击「保存会话」，首次查询完成后与同一组织的 [Platform 首页](https://platform.openai.com/home) 核对。响应缺少明确的组织 ID 时，扩展无法独立确认组织。
3. 在弹窗、设置页或 ChatGPT 侧栏查看美元余额。工具栏角标显示简写。弹窗可手动刷新、设置低余额提醒或打开账单。

扩展只读取 `https://api.openai.com/v1/dashboard/billing/credit_grants` 返回的顶层 `total_available`。例如模拟值 `42.3456789` 显示为 **US$42.35**。不从消费记录估算，不抓取已打开网页的金额。这个接口供 Platform 网页使用，字段或访问规则可能变化。

保存后立即查询，正常情况下每 10 秒后台刷新一次，无需打开 Platform 标签页。浏览器休眠、限流和断网可能延长间隔。关闭最后一个普通窗口后暂停。网络错误时上次读数会标为缓存。会话失效、组织 ID 冲突或余额字段无效时停止查询。

## 隐私与卸载

- 会话凭证的权限可能超过余额查询。请勿分享请求头、截图或含凭证的命令。扩展只把手动填写的凭证和组织 ID 发往上述接口，不读取浏览器 Cookie。两项值只保存在扩展的会话存储中，不写入同步或持久化存储。
- 余额对应手动配置的组织，可能出现在多个 ChatGPT 标签页中，不随 ChatGPT 账号自动切换。切换账号或共享屏幕前请留意侧栏和工具栏。
- 在「余额配置」点「清除会话」可停止查询并移除扩展中的会话和金额。此操作不会注销网站账户。完全退出浏览器、重载、停用或升级扩展后需重新配置。若凭证泄露，请及时注销相关网站会话。
- 卸载时先清除会话，再从扩展管理页移除扩展，刷新相关网页并删除解压目录。旧版本机组件和密钥需单独管理，桌面版 QuotaRing 不受影响。

## 下载校验与测试

`new-chat-native-3.4.2.zip` 的 SHA-256 为

```text
b0c7972a8d4964ba8218b9a2973dbd6adbc2db1b98188030a9c171d185091d41
```

包内 `SHA256SUMS.txt` 可核对每个扩展文件和随包说明。源码和测试分开存放，安装时只加载 `extension/`。

- [圆环预览](tests/preview.html) 可下载后在浏览器中打开。
- 在本目录用 Node.js 运行以下离线检查。测试金额和组织信息均为模拟数据。

```sh
node tests/contract.cjs
node tests/credit-client.cjs
node tests/credit-core.cjs
node tests/money.cjs
node tests/lifecycle.cjs
```

另需安装 Playwright 和 Microsoft Edge 才能运行 `node tests/ring.cjs` 和 `node tests/edge-direct.cjs`。发布前用隔离的 Edge 和模拟响应验证了圆环、余额、低余额提醒、10 秒静默刷新、会话失效与限流处理。本轮未在 Chrome 上复测。

## 旧版告警记录

此前从 GitHub 下载 1.1.0、1.2.0 和 2.0.0 时，Microsoft Defender 曾报告 `Trojan:Script/Ulthar.A!ml`。前两个版本的记录指向 `content.js`，2.0.0 指向 `menu.js`。原因未确认。2.0.0 的包哈希为 `7f8e33b53f27da12c9b09bb0877ae5195729ff8e0143bddbcadc67022bdc13aa`。1.0.1 仅作历史存档，请勿安装旧版。

3.4.2 不含上述两个脚本。发布前 Microsoft Defender 本地扫描未检出威胁，无法据此保证互联网下载时没有告警。如遇告警，请停止安装并保留系统隔离。

[3.1.0 原始包](archive/new-chat-native-3.1.0.zip) 仅供历史核对，SHA-256 为 `53db43daa76f3a4d7d20cc67928b06c51758d34eec191e90c39416f69c456659`。
