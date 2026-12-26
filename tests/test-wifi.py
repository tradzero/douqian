from pathlib import Path
from types import SimpleNamespace
import runpy,sys,contextlib,io
from unittest.mock import patch
from subprocess import CalledProcessError
main=runpy.run_path("dist/豆签-PWA/launch.py")["main"]
env=main.__globals__
# Supply a real path for the adb presence check. All process calls are mocked.
class Standin:
    def __init__(self,addr,handler):
        assert addr==('127.0.0.1',41856)
    def serve_forever(self):pass
    def server_close(self):pass
for case in ['existing','multiple','paired','pair','fake-ip','invalid','pair-fail','unavailable','busy','changed']:
    calls=[]
    host="192.168.50.123"
    answers=[]
    if case=='fake-ip':answers+=['198.18.0.1','']
    if case=='invalid':answers+=['127.0.0.1','foo','192.168.50.1:33333']
    answers+=[host]
    if case=='invalid':answers+=['123456','-1','0']
    answers+=['' if case=='paired' else '33333','42155']
    def fake(cmd,**kwargs):
        calls.append(cmd)
        assert cmd[0]==sys.executable
        if cmd[1]=='devices':
            data='List of devices attached\n'
            if case in ('existing','multiple'):
                data+=host+':42155 device model:PJD110\n'
            if case=='multiple':
                data+='192.168.50.124:36003 device model:PJD110\n'
            return SimpleNamespace(stdout=data)
        if cmd[-1]=='ro.product.model':
            assert case=='existing'
            return SimpleNamespace(stdout='PJD110',returncode=0)
        if cmd[1]=='pair':
            assert len(cmd)==3 and cmd[-1]==host+':33333'
            return SimpleNamespace(returncode=1 if case=='pair-fail' else 0)
        if cmd[1]=='connect':
            assert cmd[2]==host+':42155'
            return SimpleNamespace(returncode=0)
        assert cmd[1:3]==['-s',host+':42155']
        if 'get-state' in cmd:return SimpleNamespace(stdout='offline' if case=='unavailable' else 'device')
        if '--no-rebind' in cmd:
            if case=='busy':raise CalledProcessError(1,cmd)
            assert cmd[-2:]==['tcp:41856']*2
        if '--list' in cmd:return SimpleNamespace(stdout="wifi tcp:41856 "+('tcp:456' if case=='changed' else 'tcp:41856'))
        return SimpleNamespace(stdout="")
    failed=case in ['pair-fail','busy','unavailable']
    with patch.dict(env,which=lambda name: sys.executable if name=="adb" else None,run=fake,ThreadingHTTPServer=Standin),patch.object(sys,'argv',['launch.py','--wifi']),patch("builtins.input",side_effect=answers),contextlib.redirect_stdout(io.StringIO()):
        try:
            main()
            assert not failed
        except SystemExit:
            assert failed
    assert any('pair' in cmd for cmd in calls)==(case not in ['paired','existing'])
    if case=='existing':assert not any('connect' in cmd for cmd in calls)
    assert not any('198.18.' in ' '.join(cmd) for cmd in calls)
    assert any('--remove' in cmd for cmd in calls)==(not failed and case!='changed')
    assert any('shell' in cmd for cmd in calls)==(not failed)
    print('PASS wireless',case)
