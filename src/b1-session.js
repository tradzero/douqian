// 一次只允许一个操作使用精臣。空闲时一并保留 GATT、通知和跨页锁。
const B1_IDLE_MS=60000;
let idleB1=null,releasingB1Lock=null;

async function acquireB1Lock(device){
  try{
    if(navigator.locks?.request){
      // 同一次点击可能先清理超期的本页连接。只等自己的释放回调，不等待别的页面。
      if(releasingB1Lock)await releasingB1Lock;
      return await new Promise((resolve,reject)=>{
        const request=navigator.locks.request("niimbot-b1pro:"+(device.id||PREFIX),{ifAvailable:true},grant=>{
          if(!grant)throw Error("另一个豆签页面正在使用这台打印机。请在那一页取消选择，当前操作未排队");
          // 交给会话持有，直到断开蓝牙才让 Web Locks 的回调结束。
          return new Promise(release=>resolve(()=>{
            releasingB1Lock=request;
            release();
          }));
        });
        request.catch(reject);
      });
    }
  }catch(e){if(e.name!=="SecurityError")throw e}
  log("浏览器未提供跨页锁，请勿在其他页面同时操作打印机");
}

function closeB1(session,reason){
  clearTimeout(session.timer);
  try{session.printer.close()}finally{session.unlock?.()}
  if(session.printer.owned)log("精臣会话结束 · "+reason);
}
function releaseIdleB1(reason){
  if(!idleB1)return;
  const session=idleB1;
  idleB1=null;
  closeB1(session,reason);
  sync();
}
function keepB1(printer,unlock){
  const session=idleB1={printer,unlock,expires:Date.now()+B1_IDLE_MS};
  printer.idle=true;
  session.timer=setTimeout(()=>{
    if(idleB1===session)releaseIdleB1("空闲 60 秒");
  },B1_IDLE_MS);
}
function hasB1Connection(d){
  return idleB1?.printer.device===d&&!!d?.gatt.connected&&Date.now()<idleB1.expires;
}
async function useB1(d,action,job){
  if(idleB1&&!hasB1Connection(d))releaseIdleB1("连接已失效");
  const reuse=idleB1;
  const printer=reuse?.printer||new B1Printer(d,log,e=>{
    log("连接异常 · "+e.message);
    if(idleB1?.printer===printer)releaseIdleB1("连接中断");
  });
  printer.trace=trace;
  link=printer;
  if(reuse){
    clearTimeout(reuse.timer);
    idleB1=null;
    printer.idle=false;
    printer.lastStatus=null;
  }
  const no=++sessionNo,began=Date.now();
  const label="会话 "+no+(reuse?" · 复用精臣连接":" · 开始连接");
  trace(label);log(label);
  let unlock=reuse?.unlock,ok=false;
  try{
    if(!reuse){
      unlock=await acquireB1Lock(d);
      if(document.hidden||job?.backgrounded)throw Error("页面已切到后台，已取消连接");
      await printer.open();
    }
    printer.assertLive();
    if(job)guardStart(job);
    const result=await action(printer);
    ok=true;
    return result;
  }finally{
    trace("会话 "+no+" · "+(Date.now()-began)+" ms · 末次状态 "+(printer.lastStatus||"未收到"));
    if(job?.imageAttempted)trace("0xD3 最高行号 "+(printer.highRow<0?"未提供":printer.highRow)+" · 期望 "+(job.paper.h-1));
    const retain=ok&&link===printer&&!printer.dead&&d.gatt.connected&&!document.hidden&&!job?.backgrounded&&
      !printer.buffer.length&&!printer.rollTimedOut;
    if(link===printer){
      currentBattery=printer.battery??null;
      link=null;
    }
    if(retain)keepB1(printer,unlock);
    else closeB1({printer,unlock},ok?"不保留连接":"操作中止");
  }
}
