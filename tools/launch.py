#!/usr/bin/env python3
"""仅在回环地址提供豆签的静态文件。按 Ctrl+C 退出。"""
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
from shutil import which
from subprocess import run, CalledProcessError
from ipaddress import IPv4Address
import signal, sys

PORT = 41856
BASE = "http://127.0.0.1:%d/" % PORT
SITE = Path(__file__).resolve().parent / "site"
MIME = {"html":"text/html; charset=utf-8", "js":"text/javascript; charset=utf-8",
        "webmanifest":"application/manifest+json; charset=utf-8", "png":"image/png"}
FILES = {"index.html","manifest.webmanifest","pwa.js","sw.js","icon-192.png","icon-512.png",
         "apple-touch-icon.png","maskable-512.png"}

class App(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        if self.headers.get("Host") not in {"127.0.0.1:%d"%PORT, "localhost:%d"%PORT}:
            self.send_error(403)
            return
        path = urlsplit(self.path).path
        name = "index.html" if path=="/" else path[1:]
        if name not in FILES:
            self.send_error(404)
            return
        body = (SITE/name).read_bytes()
        self.send_response(200)
        self.send_header("Content-Type",MIME[name.split(".")[-1]])
        self.send_header("Content-Length",str(len(body)))
        self.send_header("Cache-Control","no-cache")
        self.send_header("X-Content-Type-Options","nosniff")
        self.end_headers()
        if self.command!="HEAD":
            self.wfile.write(body)

def wifi_host():
    while True:
        try:
            host=IPv4Address(input("手机当前 Wi-Fi 详情里的真实 IPv4 地址（不带端口）> ").strip())
            if host.is_loopback or host.is_unspecified or host.is_multicast or host.is_reserved:
                raise ValueError
            if host.packed[:2] in (bytes([198,18]),bytes([198,19])):
                print("这个地址可能属于 VPN 虚拟网卡，请在手机当前连接的 Wi-Fi 详情中核对。")
                if input("已确认是 Wi-Fi 实际地址才输入 y，回车重新填写 > ").strip().lower()!="y":
                    continue
            return str(host)
        except ValueError:
            print("请只输入手机的 IPv4 地址，例如 192.168.1.10。")

def wifi_port(prompt,optional=False):
    while True:
        value=input(prompt).strip()
        if not value and optional:
            return ""
        if value.isascii() and value.isdecimal() and len(value)<=5 and 0<int(value)<65536:
            return str(int(value))
        print("只填冒号后面的端口数字，配对码应在 adb 提示后输入。")

def bridge(wifi=False):
    adb=which("adb") or str(Path.home()/"platform-tools"/"adb")
    if not Path(adb).is_file():
        raise SystemExit("未找到 adb。请使用 HTTPS 站点，或先安装 Android SDK Platform-Tools。")
    if wifi:
        wireless=[]
        for line in run([adb,"devices","-l"],capture_output=True,text=True,check=True).stdout.splitlines():
            row=line.split()
            if len(row)>2 and row[1]=="device" and "model:PJD110" in row and (":" in row[0] or "._adb-tls-connect._tcp" in row[0]):
                wireless.append(row[0])
        if len(wireless)==1:
            target=[adb,"-s",wireless[0]]
            model=run(target+["shell","getprop","ro.product.model"],capture_output=True,text=True)
            if model.returncode==0 and model.stdout.strip()=="PJD110":
                print("已识别当前无线连接的一加 12，复用该连接。")
                return target
        print("请让手机与 Mac 连接同一可信 Wi-Fi，在手机开发者选项中打开「无线调试」。")
        print("如果无线调试界面显示 VPN 地址，下方仍请使用手机 Wi-Fi 详情中的 IPv4 地址。")
        host=wifi_host()
        print("首次使用请点「使用配对码配对设备」。配对会授权本机调试手机，授权保留至你主动撤销。")
        pairing=wifi_port("弹窗中的配对端口（已配对直接回车）> ",True)
        if pairing:
            print("请在接下来的 adb 提示中输入配对码，无需发给其他人。")
            if run([adb,"pair",host+":"+pairing]).returncode:
                raise SystemExit("配对未成功，请重新打开配对弹窗，核对地址、端口和配对码。")
        serial=host+":"+wifi_port("无线调试主页面的连接端口（只填冒号后的数字）> ")
        run([adb,"connect",serial],check=True)
        target=[adb,"-s",serial]
        state=run(target+["get-state"],capture_output=True,text=True)
        if state.stdout.strip()!="device":
            raise SystemExit("未连上指定手机。请检查无线调试主页面的连接端口、配对授权和 Wi-Fi。")
        return target
    serial=run([adb,"-d","get-serialno"],check=True,capture_output=True,text=True).stdout.strip()
    if not serial or serial=="unknown":
        raise SystemExit("请只连接一台已授权 USB 调试的安卓手机。")
    return [adb,"-s",serial]

def exit_now(*args):
    raise KeyboardInterrupt

def main():
    if any(not (SITE/file).is_file() for file in FILES):
        raise SystemExit("缺少应用文件，请解压完整安装包并保留 site 文件夹。")
    try:
        app=ThreadingHTTPServer(("127.0.0.1",PORT),App)
    except OSError:
        raise SystemExit("本机端口 %d 已被占用。请先关闭先前启动的豆签服务，再重试。"%PORT)
    cmd=None
    wifi="--wifi" in sys.argv
    medium="无线" if wifi else "USB"
    port="tcp:%d"%PORT
    try:
        for signum in (signal.SIGINT,signal.SIGTERM,signal.SIGHUP):
            signal.signal(signum,exit_now)
        if "--android" in sys.argv or wifi:
            try:
                adb=bridge(wifi)
                run(adb+["reverse","--no-rebind",port,port],check=True)
                cmd=adb
            except CalledProcessError:
                raise SystemExit("未能建立%s转发。请核对手机连接和授权，确认手机端口 41856 没有被占用。"%medium)
            run(adb+["shell","am","start","-a","android.intent.action.VIEW","-d",BASE,"-p","com.android.chrome"],check=False)
            print("如未自动打开，请在手机 Chrome 手动输入",BASE)
            print("完成安装且离线就绪后，按 Control+C 停止转发，再"+("关闭手机无线调试。" if wifi else "拔线。"))
        elif "--serve-only" not in sys.argv:
            run(["/usr/bin/open","-a","Google Chrome",BASE],check=False)
        print("豆签已启动",BASE,flush=True)
        print("安装并看到「离线就绪」后，按 Control+C 退出。",flush=True)
        app.serve_forever()
    except (KeyboardInterrupt,EOFError):
        pass
    finally:
        app.server_close()
        if cmd:
            try:
                state=run(cmd+["reverse","--list"],capture_output=True,text=True,timeout=5)
                if any(line.split()[-2:]==[port,port] for line in state.stdout.splitlines()):
                    run(cmd+["reverse","--remove",port],check=True,timeout=5)
                    print("已移除本次%s转发。"%medium)
            except Exception:
                print("无法确认转发状态，请"+("关闭手机无线调试。" if wifi else "断开 USB 连接。"))
        if wifi:
            print("请在手机上关闭无线调试。若不再使用，可在已配对设备中取消保存这台 Mac。")
        print("豆签本地服务已停止。")

if __name__=="__main__":
    main()
