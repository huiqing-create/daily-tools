"""从扩展源码生成 ZIP 和共用同一实现的油猴脚本。"""

import hashlib
import json
import zipfile
from pathlib import Path


def build():
    base = Path(__file__).resolve().parent
    source = base / "extension"
    manifest = json.loads((source / "manifest.json").read_text(encoding="utf-8"))
    version = manifest["version"]
    script = manifest["content_scripts"][0]
    header = f"""// ==UserScript==
// @name         ChatGPT 新聊天右键链接
// @namespace    local.chatgpt.new-chat-link
// @version      {version}
// @description  在 ChatGPT 和 DeepSeek 网页版右键打开新对话，支持中键和 Ctrl 点击。
"""
    for pattern in script["matches"]:
        header += f"// @match        {pattern}\n"
    header += """// @run-at       document-start
// @noframes
// @grant        none
// @license      MIT
// ==/UserScript==

"""
    names = ["manifest.json", "content.js", "guide.html", *manifest["icons"].values()]
    files = {name: (source / name).read_bytes() for name in names}
    (base / "new-chat.user.js").write_bytes(header.encode("utf-8") + files["content.js"])

    output = base / "downloads" / f"chatgpt-new-chat-{version}.zip"
    output.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(output, "w") as archive:
        for name, data in files.items():
            # 固定时间和文件权限，避免本机文件时间影响压缩包的校验值。
            entry = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            entry.create_system = 0
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED)
    with zipfile.ZipFile(output) as archive:
        if archive.namelist() != names or any(archive.read(k) != v for k, v in files.items()):
            raise ValueError("压缩包与源码不一致")
    print(output.name, "SHA-256", hashlib.sha256(output.read_bytes()).hexdigest())


if __name__ == "__main__":
    build()
