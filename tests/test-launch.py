from pathlib import Path
from types import SimpleNamespace
import runpy,sys,contextlib,io
from unittest.mock import patch
from subprocess import CalledProcessError
base=Path("dist/豆签-PWA")
main=runpy.run_path(str(base/"launch.py"))["main"]
env=main.__globals__
# Supply a real path for the adb presence check. All process calls are mocked.
class App:
    def __init__(self,addr,handler):
        assert addr==('127.0.0.1',41856)
    def serve_forever(self):pass
    def server_close(self):pass
for case in ['mac','usb','busy','not-connected','changed']:
    calls=[]
    def fake(cmd,**kwargs):
        calls.append(cmd)
        if cmd[0]=='/usr/bin/open':
            assert case=='mac' and cmd[-1]=='http://127.0.0.1:41856/'
        if 'get-serialno' in cmd:
            if case=='not-connected':raise CalledProcessError(1,cmd)
            return SimpleNamespace(stdout="TESTUSB")
        if '--no-rebind' in cmd:
            if case=='busy':raise CalledProcessError(1,cmd)
            assert cmd[-2:]==['tcp:41856']*2
        if '--list' in cmd:return SimpleNamespace(stdout="UsbFfs tcp:41856 "+('tcp:456' if case=='changed' else 'tcp:41856'))
        return SimpleNamespace(stdout="")
    with patch.dict(env,which=lambda name: sys.executable if name=="adb" else None,run=fake,ThreadingHTTPServer=App),patch.object(sys,'argv',['launch.py']+([] if case=='mac' else ['--android'])),contextlib.redirect_stdout(io.StringIO()):
        try:main()
        except SystemExit:
            assert case in ['busy','not-connected']
    if case=='usb':assert calls[-1][-3:]==['reverse','--remove','tcp:41856']
    else:assert not any('--remove' in a for a in calls)
    if case in ['usb','changed']:
        assert any(cmd[-2:]==['-p','com.android.chrome'] for cmd in calls)
    else:assert not any('shell' in a for a in calls)
    print('PASS launcher',case)
