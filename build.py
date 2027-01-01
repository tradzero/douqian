"""Build the standalone HTML and the installable PWA with the Python standard library."""
from hashlib import sha256
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
PWA = SRC / "pwa"
DIST = ROOT / "dist"
OUT = DIST / "豆签-PWA"
MODULES = (
    "style.css", "protocol.js", "render.js", "b1.js", "card.js", "safety.js",
    "roll.js", "b1-session.js", "app.js", "controls.js", "import.js", "transfer.js", "library.js",
    "diagnostics.js", "experience.js",
)
ASSETS = ("manifest.webmanifest", "icon-192.png", "icon-512.png",
          "maskable-512.png", "apple-touch-icon.png")


def read(path):
    return path.read_text(encoding="utf-8")


def insert(text, marker, replacement):
    if text.count(marker) != 1:
        raise ValueError(f"Expected exactly one {marker!r}")
    return text.replace(marker, replacement)


def render():
    html = read(SRC / "page.html")
    # Keep the notice inside the document so exported designs retain it too.
    html = insert(html, "</head>", "<!--\n" + read(ROOT / "LICENSE") + "-->\n</head>")
    for filename in MODULES:
        code = read(SRC / filename)
        if filename == "b1.js":
            license_text = read(ROOT / "third_party/niimbot-web-bluetooth/LICENSE")
            code = "/*\n" + license_text + "*/\n" + code
        marker = "/* " + Path(filename).stem.upper() + " */"
        html = insert(html, marker, code)
    # The title, header and diagnostic logs must identify the same release.
    version = json.loads(read(ROOT / "package.json"))["version"].split("-")[0]
    major, minor, patch = map(int, version.split("."))
    display = f"{major}.{minor}" + (f".{patch}" if patch else "")
    return html.replace("__APP_VERSION__", display)


def standalone(html, preferences):
    setup = """(() => {
  if(originalDesign || !window.location?.pathname)return;
  const storageKey="beanpress:file:"+window.location.pathname;
"""
    return insert(html, "</body>", "<script>\n" + setup + preferences + "})();\n</script>\n</body>")


def installable(html):
    csp = html.split('http-equiv="Content-Security-Policy" content="')[1].split('"')[0]
    policy = csp.replace("script-src ", "script-src 'self' ").replace("img-src ", "img-src 'self' ")
    policy += "; manifest-src 'self'; worker-src 'self'; connect-src 'self'"
    html = insert(html, f'content="{csp}"', f'content="{policy}" data-portable="{csp}"')
    head = """<link data-pwa rel="manifest" href="./manifest.webmanifest">
<link data-pwa rel="icon" type="image/png" href="./icon-192.png">
<link data-pwa rel="apple-touch-icon" href="./apple-touch-icon.png">
<meta data-pwa name="apple-mobile-web-app-capable" content="yes">
<meta data-pwa name="mobile-web-app-capable" content="yes">
<style data-pwa>""" + read(PWA / "pwa.css") + """</style>
<script data-pwa src="./pwa.js" defer></script>
</head>"""
    return insert(html, "</head>", head)


def build():
    DIST.mkdir(exist_ok=True)
    html = render()
    prefs = read(SRC / "preferences.js")
    (DIST / "豆签-双机试用版.html").write_bytes(standalone(html, prefs).encode())

    site = {"index.html": installable(html).encode()}
    site.update({name: (PWA / name).read_bytes() for name in ASSETS})
    client = insert(read(PWA / "pwa.js"), "/* PREFERENCES */", prefs)
    worker = read(PWA / "sw.js")
    # Keep the ordering stable. Both scripts refer to the same offline cache.
    version = sha256(b"".join(site.values()) + client.encode() + worker.encode()).hexdigest()[:14]
    site["pwa.js"] = insert(client, "__BUILD__", version).encode()
    site["sw.js"] = insert(worker, "__BUILD__", version).encode()

    files = {"site/" + name: data for name, data in site.items()}
    files["LICENSE"] = (ROOT / "LICENSE").read_bytes()
    files["launch.py"] = (ROOT / "tools/launch.py").read_bytes()
    files["安装说明.md"] = (ROOT / "docs/安装说明.md").read_bytes()
    for title, arg in (("Mac 启动豆签", ""), ("安卓 USB 打开豆签", " --android"),
                       ("安卓无线打开豆签", " --wifi")):
        files[title + ".command"] = ("""#!/bin/zsh
cd -- "$(dirname -- "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
exec python3 ./launch.py""" + arg + "\n").encode()

    # Only package declared files. Never include other files left in dist by the user.
    with ZipFile(OUT.with_suffix(".zip"), "w") as archive:
        for name, data in sorted(files.items()):
            path = OUT / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
            mode = 0o755 if name.endswith(".command") else 0o644
            path.chmod(mode)
            entry = ZipInfo(OUT.name + "/" + name)
            entry.create_system = 3
            entry.external_attr = (0o100000 | mode) << 16
            archive.writestr(entry, data, compress_type=ZIP_DEFLATED)
    print("PWA", version, "→", DIST)


if __name__ == "__main__":
    build()
