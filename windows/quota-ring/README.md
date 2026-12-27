# QuotaRing 1.1

[下载 Windows x64 版（ZIP）](https://github.com/huiqing-create/daily-tools/raw/refs/heads/main/windows/quota-ring/downloads/QuotaRing-1.1-Windows.zip) · [源码](src/) · [测试](tests/) · [返回工具目录](../../)

在 ChatGPT 桌面版的 Codex 侧栏中显示剩余额度。例如圆心的 **91** 表示当前周期剩余 91%。工具沿用原生圆环与官方任务栏图标，鼠标可穿透数字层，原按钮的点击和悬停提示仍可使用。

## 开始使用

1. 将 ZIP 解压到固定的可写目录。旧版正在运行时，先从托盘退出旧 QuotaRing。ChatGPT 可以保持运行。希望沿用旧周期时，把原来的 `QuotaRing.ini` 复制到新目录。
2. 双击 `QuotaRing.exe`。工具在通知区域显示绿色圆环图标。使用现有官方入口打开 ChatGPT，进入 Codex，展开侧栏。
3. 如需自动附加，右击托盘图标，勾选「登录 Windows 后自动待命」。以后登录时工具会自动等待客户端，客户端退出后重新待命。

工具不会代为启动或关闭 ChatGPT。主动从托盘退出工具后，下次登录前如需继续使用，可重新双击 EXE。移动目录前请先取消自动待命，移到新目录后再开启。

## 数字何时显示

- 圆心完整可见时，切到别的应用仍显示数字。其他窗口盖住部分或全部数字时，整组隐藏，移开后重新读取。
- 最小化、收起侧栏、没有可信的剩余值或出现读数冲突时，数字隐藏。同一时间只跟随一个窗口。
- 可在托盘选择「自动识别」「5 小时额度」或「每周额度」。自动模式识别到 Plus 时选 5 小时，Pro 时选每周。套餐未知且双周期都可用时提示选择。固定模式没有对应值时不借用其他周期。
- 工具通过 Windows 辅助功能读取用量按钮已有的信息。网站或桌面客户端改版可能影响识别。若没有数字，请检查官方圆环是否存在，并尝试托盘的「重新检测」。

## 卸载

先取消「登录 Windows 后自动待命」，再选择「退出工具」，删除解压目录即可。若已提前删除程序，按 Win+R 输入 `shell:startup`，仅删除对应的 `QuotaRing.lnk`。

程序为独立的未签名 EXE，无需管理员权限。保存周期后在同目录生成 `QuotaRing.ini`。诊断日志默认关闭。自动待命只为当前用户创建启动快捷方式。工具不访问网络、不读取登录文件、不修改客户端。

## 从源码构建

Windows x64 上使用 Zig 0.14.1。在本目录用 PowerShell 运行以下命令，按本机位置替换编译器路径。

```powershell
$env:ZIG_EXE = 'D:\tools\zig\zig.exe'
.\build.cmd test
```

只构建时执行 `build.cmd`，产物为 `build\QuotaRing.exe`。默认测试使用独立目录、模拟按钮和临时启动文件夹，不会修改系统启动项。可选的 `tests/live.cpp` 和 `tests/cycle.cpp` 不在默认流程中，后者只供隔离的模拟宿主测试使用。

1.1 的 156 项自动化检查通过。已在 Windows 11 x64 验证真实桌面端的失焦显示、部分和完全遮挡及自动恢复。Windows 已识别启动项，并已验证由该快捷方式启动。客户端完全退出再打开使用模拟宿主验证，未通过注销 Windows 验证登录流程。

## 校验

| 文件 | SHA-256 |
| --- | --- |
| QuotaRing-1.1-Windows.zip | `a7f91e6c9c90b681a1ffbaa1c63e412cc23e5e43b68a855d3f7d71d43b122992` |
| QuotaRing.exe | `86171392f7a98b6c185ab1b0e673875cb6d150cb8cc9fa22f3e61be637ff317b` |

独立非官方工具，与 OpenAI 无隶属关系。
