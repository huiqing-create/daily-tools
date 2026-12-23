"""打包原生菜单扩展并校验 ZIP 内容。"""
import hashlib
import json
import zipfile
from pathlib import Path


def build():
    base = Path(__file__).resolve().parent
    source = base / "extension"
    manifest = json.loads((source / "manifest.json").read_text(encoding="utf-8"))
    version = manifest["version"]
    names = ["manifest.json", "menu.js", "guide.html", *manifest["icons"].values()]
    files = {name: (source / name).read_bytes() for name in names}
    if set(names) != {p.relative_to(source).as_posix() for p in source.rglob("*") if p.is_file()}:
        raise ValueError("扩展目录有未列入清单的文件，请检查后再打包")
    output = base / "downloads" / f"chatgpt-new-chat-{version}.zip"
    output.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(output, "w") as archive:
        for name, data in files.items():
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
