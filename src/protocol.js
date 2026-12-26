"use strict";
// LP0034B · LP5125TKEPrint · 逐张提交，定长 12 mm，浓度 4，切割字段为 0。
const SERVICE="0000e0ff-3c17-d293-8e48-14fe2e4da212";
// 机器广播 FEE7。发现后使用完整的 E0FF 服务进行通信。
const ADVERTISED=0xfee7;
const PREFIX="LP0034B";
const hex=a=>Array.from(a,n=>n.toString(16).toUpperCase().padStart(2,"0")).join(" ");
const u16=(a,i)=>a[i]|(a[i+1]<<8);
function word(a,i,x){a[i]=x&255;a[i+1]=(x>>8)&255}
const sum=a=>a.reduce((s,n)=>s+n,0)&65535;
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
const validCopies=n=>Number.isInteger(n)&&n>=1&&n<=99;
function command(op,arg1=0,arg2=0) {
  const frame=Uint8Array.of(126,90,12,0,16,1,170,op,0,0,0,1,0,0,0,0);
  word(frame,12,arg1);word(frame,14,arg2);
  word(frame,8,sum(frame.subarray(10)));
  return frame;
}
function packColumns(data,channels=4) {
  const w=data.length/(channels*64);
  if(![3,4].includes(channels)||!Number.isInteger(w)||w<=0||w%8)throw Error("点阵尺寸不符");
  const pixels=new Uint8Array(w*8);
  for(let y=0, p=0;y<64;y++){
    for(let x=0;x<w;x++,p+=channels){
      if(ink(data[p],data[p+1],data[p+2]))pixels[x*8+(y>>3)] |= 1<<(y&7);
    }
  }
  return pixels;
}
function prepare(pixels) {
  const blocks=[];
  for(let start=0;start<pixels.length;start+=440*8) {
    const body=pixels.subarray(start,start+440*8);
    const block=new Uint8Array(body.length+14);
    const flags=(start===0?2:0)|(start+body.length===pixels.length?12:0);
    block.set([flags,0x10,0,0,8,0,1,0,1,0,0,0],2);
    word(block,4,body.length/8);
    block.set(body,14);
    let check=sum(block.subarray(2,14));
    for(let i=255;i<block.length;i+=256)check+=block[i];
    word(block,0,check);
    const count=Math.ceil(block.length/500);
    const frames=[command(0x5a,512,count)];
    for(let i=0;i<count;i++){
      const pkt=new Uint8Array(512);
      pkt.set([126,90,252,1,16,2,170,6+(i%2),0,0,i,count]);
      pkt.set(block.subarray(i*500,i*500+500),12);
      word(pkt,8,sum(pkt.subarray(10)));
      frames.push(pkt);
    }
    frames.push(command(0x10));
    blocks.push(frames);
  }
  return blocks;
}
function checkFrame(a,tx) {
  const data=tx.length===512;
  if(a.length<8||a[0]!==126||a[1]!==90||u16(a,2)+4!==a.length||a[4]!==16||a[6]!==85)
    throw Error("回包格式与预期不符");
  if(data){
    // LP0034B 实机首包回显 10 03 55 06，长度字段 13 00，即 23 字节。
    // Android 的 8 字节读取缓冲区不能用作 BLE 的帧长，保留旧版短应答兼容。
    const short=a.length===8&&(a[5]===3||a[5]===4);
    const full=a.length===23&&a[5]===3;
    if((!short&&!full)||a[7]!==tx[7])
      throw Error("未识别第 "+(tx[10]+1)+" 包的应答");
  }else{
    if(a[5]!==3||a[7]!==tx[7])throw Error("命令 0x"+hex([tx[7]])+" 回显不匹配");
    const length=tx[7]===0x11?26:[0x12,0x13,0x5a,0x10].includes(tx[7])?23:0;
    if(a.length!==length)throw Error("命令 0x"+hex([tx[7]])+" 应答长度异常（"+a.length+" 字节）");
  }
  if(a.length!==8&&(a.length<10||u16(a,8)!==sum(a.subarray(10))))throw Error("回包校验值不匹配");
  // 23 字节应答的状态字段按同一机型 0x11 的位置检查。传输中的执行位和打印位可置位。
  if(a.length===23&&tx[7]!==0x11)decodeStatus(a);
  return a;
}
function decodeStatus(a) {
  const faults=[[14,2,"耗材读写异常"],[14,4,"耗材用尽"],[14,8,"耗材型号异常"],
    [15,3,"系统错误"],[16,8,"上盖打开"],[17,1,"标签带安装异常"],[17,2,"切刀异常"]]
    .filter(([i,mask])=>a[i]&mask).map(v=>v[2]);
  if(faults.length)throw Error("设备报告"+faults.join("、"));
  return {buffer:!!(a[14]&1),busy:!!(a[15]&4),printing:!!(a[16]&64)};
}
function requireIdle(s){
  if(s.printing||s.buffer||s.busy)throw Error("打印机正在工作，请等待空闲。若上次传输中断且仍显示「蓝牙打印中」，请按机身【取消】键");
}
class BleTimeout extends Error {}
async function timed(promise,ms,what) {
  let timer;
  try {
    return await Promise.race([promise,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(new BleTimeout(what+"超时")),ms);
    })]);
  }finally{clearTimeout(timer)}
}
const validDevice=d=>Boolean(d&&d.gatt&&d.name&&d.name.trim().startsWith(PREFIX));
// 超时不会取消浏览器的 connect()。只允许当前尝试释放同一 GATT 对象。
const gattAttempts=new WeakMap();
class Printer {
  constructor(device,log,lost){
    this.device=device;this.log=log;this.lost=lost;this.dead=false;
    this.onDisconnect=()=>this.fail(Error("蓝牙连接已断开"));
    this.receive=event=>{
      const v=event.target.value;
      const piece=new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
      this.log("RX  "+hex(piece));
      const p=this.pending;
      if(!p||!p.lastWrite||p.done){this.fail(Error("收到额外或提前的应答"));return}
      p.raw.push(...piece);
      if(p.raw.length<4)return;
      const n=u16(p.raw,2)+4;
      if(n<8||n>512||p.raw[0]!==126||p.raw[1]!==90||p.raw.length>n){
        this.fail(Error("回包帧头或长度异常"));return;
      }
      if(p.raw.length===n){
        try{p.done=true;p.resolve(checkFrame(Uint8Array.from(p.raw),p.frame))}
        catch(e){this.fail(e)}
      }
    };
  }
  fail(err) {
    if(this.dead)return;
    this.close(err);
    this.lost(err);
  }
  close(err=Error("已断开连接")) {
    if(this.dead)return;
    this.dead=true;this.reason=err;
    this.pending?.reject(err);
    this.notify?.removeEventListener("characteristicvaluechanged",this.receive);
    this.device.removeEventListener("gattserverdisconnected",this.onDisconnect);
    this.releaseGatt();
  }
  releaseGatt(){
    const gatt=this.device.gatt;
    if(this.owned&&gattAttempts.get(gatt)===this.attempt&&gatt.connected)gatt.disconnect();
  }
  async connectGatt(label){
    const d=this.device;
    if(d.gatt.connected)throw Error("设备已有连接，请先断开");
    this.owned=true;
    this.attempt={};
    gattAttempts.set(d.gatt,this.attempt);
    d.addEventListener("gattserverdisconnected",this.onDisconnect);
    this.log("GATT · 开始连接");
    const connecting=d.gatt.connect();
    connecting.then(()=>{if(this.dead)this.releaseGatt()},()=>{});
    const server=await timed(connecting,12000,label);
    this.assertLive();
    return server;
  }
  assertLive() {
    if(this.dead)throw this.reason;
    if(!validDevice(this.device)||!this.device.gatt.connected)throw Error("打印机连接不可用");
  }
  async open(){
    const d=this.device;
    if(this.dead)throw this.reason;
    if(!validDevice(d))throw Error("请选择名称以 LP0034B 开头的打印机");
    const server=await this.connectGatt("连接打印机");
    this.log("GATT · 已连接，查找 E0FF 服务");
    const service=await timed(server.getPrimaryService(SERVICE),6000,"查找 E0FF 服务");
    this.assertLive();
    this.log("E0FF · 查找 FFE1 通知特征");
    this.notify=await timed(service.getCharacteristic(0xffe1),5000,"查找 FFE1");
    this.assertLive();
    this.log("E0FF · 查找 FFE9 写入特征");
    this.writer=await timed(service.getCharacteristic(0xffe9),5000,"查找 FFE9");
    this.assertLive();
    if(!this.notify.properties.notify||!this.writer.properties.write||!this.writer.writeValueWithResponse)
      throw Error("设备的通知或写入属性不匹配");
    this.notify.addEventListener("characteristicvaluechanged",this.receive);
    this.log("FFE1 · 开启通知");
    await timed(this.notify.startNotifications(),5000,"开启通知");
    this.assertLive();
    this.log("E0FF  FFE1 通知已开启，FFE9 带应答写入");
    // 仅在硕方新连接时缓冲一次，避免订阅完成后紧接着写入首帧。
    await sleep(300);
    this.assertLive();
  }
  async exchange(frame,onWritten){
    this.assertLive();
    if(this.pending)throw Error("上一条指令尚未完成");
    const data=frame.length===512;
    const firstStatus=!this.sentFrame&&!data&&frame[7]===0x11;
    this.sentFrame=true;
    const preflight=firstStatus||(!data&&frame[7]===0x12);
    const label=data?"图像包 "+(frame[10]+1)+"/"+frame[11]:"命令 0x"+hex([frame[7]]);
    this.log("TX  "+hex(frame.subarray(0,data?12:16))+(data?" …   "+label+" · 4 × 128 B":""));
    const p={frame,raw:[],lastWrite:false,done:false,written:false};
    const start=Date.now();
    const answer=new Promise((resolve,reject)=>{p.resolve=resolve;p.reject=reject});
    this.pending=p;
    const write=async()=>{
      for(let i=0;i<frame.length;i+=128) {
        if(i)await sleep(10);
        this.assertLive();
        if(this.pending!==p)throw Error("任务已过期");
        p.lastWrite=i+128>=frame.length;
        await this.writer.writeValueWithResponse(frame.slice(i,i+128));
      }
      p.written=true;
      if(!this.dead)onWritten?.();
      if(preflight&&!this.dead)this.log("FFE9 · 0x"+hex([frame[7]])+" 蓝牙写入已确认 · "+(Date.now()-start)+" ms");
    };
    try{
      const [,ack]=await timed(Promise.all([write(),answer]),data?8000:5500,label+" 等待回复");
      this.assertLive();
      if(preflight)this.log(label+" 写入与回包均完成 · "+(Date.now()-start)+" ms");
      if(firstStatus)this.trace?.("首条 0x11 · "+(Date.now()-start)+" ms");
      if(!data&&frame[7]===0x11)this.lastStatus=hex(ack.subarray(14,20));
      return ack;
    }catch(e){
      if(e instanceof BleTimeout){
        const bytes=p.raw.length;
        const detail=!p.written?"FFE9 写入未确认，FFE1 已收 "+bytes+" 字节":
          bytes?"FFE9 写入已确认，FFE1 回复不完整，已收 "+bytes+" 字节":"FFE9 写入已确认，FFE1 未收到回复";
        e.message=label+" 超时（"+detail+"）";
        e.opcode=frame[7];
        // 只考虑新会话首次状态查询和检查命令，不包含后续的 0x11 轮询。
        e.preflight=preflight;
        e.missingCheck=preflight&&p.written&&bytes===0&&!this.dead&&this.device.gatt.connected;
        this.log(e.message+" · "+(Date.now()-start)+" ms");
      }
      this.close(e);
      throw e;
    }finally{this.pending=null}
  }
  async status(){return decodeStatus(await this.exchange(command(0x11)))}
  async waitFor(stage){
    const final=stage==="finish", check=stage==="check";
    const limit=final?40:check?10:40;
    for(let i=0;i<limit;i++){
      if(i||final)await sleep(final?500:100);
      const state=await this.status();
      if(check&&state.printing)throw Error("设备已有打印任务");
      if(final||check) {
        if(!state.printing&&!state.buffer&&!state.busy)return;
      }else if(!state.buffer)return;
    }
    throw Error(final?"等待打印机空闲超时":check?"设备检查超时":"等待缓冲区超时");
  }
  async printJob(job,progress){
    if(this.printing)throw Error("打印任务正在进行");
    if(job.started||job.completed||job.commitSent)throw Error("已开始的打印任务不能重新提交");
    if(!validCopies(job.copies)||job.device!==this.device)throw Error("打印份数或设备不匹配");
    this.printing=true;
    job.completed=0;
    try{await this.printCopies(job,progress)}
    finally{this.printing=false}
  }
  async printCopies(job,progress){
    if(job.profile!=="supvan"||!job.blocks.length)throw Error("硕方任务不匹配");
    // 复用同一份点阵。每张均完成原有单张握手，等到空闲才开始下一张。
    while(job.completed<job.copies&&!job.stopAfter){
      job.started=false;job.commitSent=false;job.acknowledged=0;
      job.block=0;job.committed=0;job.commitWritten=false;
      guardStart(job);
      progress("正在检查设备和耗材…");
      requireIdle(await this.status());
      // 给上一条状态通知和下一次写入留出间隔。始终要求 0x12 有效应答。
      await sleep(120);
      if(job.canRecheck&&!job.canRecheck())throw Error("设备复查中断，未启动打印");
      await this.exchange(command(0x12));
      await this.waitFor("check");
      if(job.canRecheck&&!job.canRecheck())throw Error("设备复查中断，未启动打印");
      job.canRecheck=null;
      progress("设备检查通过，正在开始打印…");
      this.assertLive();
      startSheet(job);
      await this.exchange(command(0x13));
      let count=0;
      for(const frames of job.blocks){
        job.block++;
        await sleep(20);
        await this.waitFor("buffer");
        job.stage="第 "+job.block+"/"+job.blocks.length+" 块";
        this.trace?.(job.stage+" · "+(frames.length-2)+" 包");
        await this.exchange(frames[0]);
        for(const packet of frames.slice(1,-1)){
          progress("正在发送点阵 · "+(++count)+" / "+job.packets+" 包"+(job.blocks.length>1?" · "+job.stage:""));
          await this.exchange(packet);
          job.acknowledged=count;
        }
        await sleep(50);
        this.assertLive();
        beginCommit(job);
        await this.exchange(frames[frames.length-1],()=>commitWritten(job));
        job.committed=job.block;
        checkpoint(job,"第 "+job.block+" 块提交已应答");
      }
      progress("数据已提交，等待打印机空闲…");
      await this.waitFor("finish");
      job.completed++;
      job.started=false;
      this.trace?.("第 "+job.completed+" 张已回到空闲 · 状态 "+this.lastStatus);
      clearCheckpoint(job);
      if(document.hidden||job.backgrounded)job.stopAfter=true;
    }
  }
}
