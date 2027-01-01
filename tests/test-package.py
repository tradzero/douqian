"""Verify the distribution without opening a browser, ADB or a Bluetooth device."""
import json
from pathlib import Path
import re
import runpy
from zipfile import ZipFile

dist = Path("dist")
bundle = dist / "豆签-PWA"
site = bundle / "site"
launcher = runpy.run_path(str(bundle / "launch.py"))
assert launcher["BASE"] == "http://127.0.0.1:41856/"
manifest = json.loads((site / "manifest.webmanifest").read_bytes())
assert manifest["id"] == manifest["scope"] == manifest["start_url"] == "./"
for icon in manifest["icons"]:
    assert (site / icon["src"]).is_file()

worker = (site / "sw.js").read_text(encoding="utf-8")
client = (site / "pwa.js").read_text(encoding="utf-8")
version = re.search(r'prefix\+"([0-9a-f]{14})"', worker).group(1)
assert version in client
offline_files = json.loads(re.search(r"const resources=(\[.*?\]);", worker).group(1))
assert set(offline_files) == launcher["FILES"] - {"sw.js"}
single = (dist / "豆签-双机试用版.html").read_text(encoding="utf-8")
app = (site / "index.html").read_text(encoding="utf-8")
release = json.loads(Path("package.json").read_bytes())["version"].split("-")[0]
display = re.sub(r"\.0$", "", release)
for html in (single, app):
    assert html.count('id="rollBox"') == 1
    assert html.index('<header>') < html.index('id="connect"') < html.index('id="rollBox"') < html.index('</header>')
    assert "__APP_VERSION__" not in html and f'const APP_VERSION="{display}"' in html
    assert f"v{display} β</title>" in html and f"<small>v{display} β</small>" in html
assert 'data-pwa src="./pwa.js"' in app and '<script data-pwa' not in single
for notice in ("LICENSE", "third_party/niimbot-web-bluetooth/LICENSE"):
    license_text = Path(notice).read_text(encoding="utf-8")
    assert license_text in single and license_text in app
assert (bundle / "LICENSE").read_bytes() == Path("LICENSE").read_bytes()

commands = {"Mac 启动豆签.command", "安卓 USB 打开豆签.command", "安卓无线打开豆签.command"}
paths = commands | {"LICENSE", "launch.py", "安装说明.md"} | {"site/" + name for name in launcher["FILES"]}
with ZipFile(bundle.with_suffix(".zip")) as archive:
    assert sorted(archive.namelist()) == sorted(bundle.name + "/" + name for name in paths)
    for name in paths:
        entry = archive.getinfo(bundle.name + "/" + name)
        assert archive.read(entry) == (bundle / name).read_bytes()
        assert bool(entry.external_attr >> 16 & 0o111) == (name in commands)
print("PASS standalone, offline cache, launcher and archive", version)
