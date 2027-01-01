// 精臣 B1 Pro 黑白间隙纸。帧与时序参考 iscarelli/niimbot-web-bluetooth
// aa8d33baf36414f1c284792391373e5907535987 和 MultiMote/niimbluelib 的公开资料。
// B1 和 B1 Pro 都可能广播 B1，识别必须以 0x48 实际回包为准。
const B1_SERVICE="e7810a71-73ae-499d-8c15-faa9aef0c3f2";
const B1_CHAR="bef8d6c9-9c21-4c9e-b632-bd58c1009f9f";
const b1Candidate=d=>!!(d?.gatt&&d.name?.trim().startsWith("B1"));
const readBE=(data,i=0)=>(data[i]<<8)|data[i+1];
// 0x1B：跳过标签 UID 和序列号，只提取商品码、计数和类型。限额不是容量。
function decodeRoll(data){
  if(data.length<15)return null;
  const codeEnd=9+data[8];
  if(codeEnd>=data.length)return null;
  const p=codeEnd+1+data[codeEnd],tail=data.length-p;
  if(![5,7,15].includes(tail))return null;
  const raw=String.fromCharCode(...data.slice(9,codeEnd));
  const code=/^[0-9A-Za-z_.-]{1,32}$/.test(raw)?raw:"";
  const used=readBE(data,p+2),capacity=tail>=7?readBE(data,p+5):0;
  const valid=capacity>0&&capacity!==65535&&used!==65535;
  return {code,type:data[p+4],capacity:valid?capacity:null,remaining:valid?Math.max(0,capacity-used):null};
}
function niimFrame(cmd,payload){
  if(payload.length>255)throw Error("精臣数据过长");
  const b=Uint8Array.of(85,85,cmd,payload.length,...payload,0,170,170);
  b[b.length-3]=b.subarray(2,-3).reduce((x,y)=>x^y,0);
  return b;
}
function niimRows(img){
  const {data,width:w,height:h}=img;
  if(w<1||w>576||h<1||h>4200||data.length!==4*w*h)throw Error("B1 Pro 点阵尺寸错误");
  const packets=[],stride=Math.ceil(w/8);
  let first=0,bits,black=0;
  function emit(end){
    const header=[first>>8,first&255],run=end-first;
    packets.push(black?niimFrame(0x85,[...header,0,black&255,black>>8,run,...bits]):
      niimFrame(0x84,[...header,run]));
  }
  for(let y=0;y<h;y++){
    const row=new Uint8Array(stride);
    let n=0;
    for(let x=0;x<w;x++)if(data[(y*w+x)*4]===0){row[x>>3]|=128>>(x&7);n++}
    if(bits&&y-first<200&&black===n&&row.every((v,i)=>bits[i]===v))continue;
    if(bits)emit(y);
    first=y;bits=row;black=n;
  }
  emit(h);
  if(!packets.some(row=>row[2]===0x85))throw Error("标签为空");
  return packets;
}
class B1Printer extends Printer{
  constructor(...args){
    super(...args);
    this.buffer=[];this.highRow=-1;this.rowPacket=0;this.polling=false;
  }
  receive(event){
    if(this.dead)return;
    // 两次操作之间没有待答命令。迟到的数据不能交给下一次复查。
    if(this.idle){this.fail(Error("空闲时收到额外通知，已释放连接"));return}
    const v=event.target.value,buffered=this.buffer.length;
    try{
      const part=new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
      // 独立的四零通知可能落在传图或提交后的页数轮询期间。
      // 不动残帧、待答命令和超时，尤其不能代替任何一条确认。
      const phase=this.rowPacket?"点阵第 "+this.rowPacket+" 包":this.polling?"页数轮询":"";
      const waiting=this.pending?.expect;
      if(phase&&(!this.pending||this.polling&&waiting===0xb3)&&!buffered&&part.length===4&&part.every(x=>x===0)){
        this.log("RX  00 00 00 00 · "+phase+" · 独立通知");
        return;
      }
      this.buffer.push(...part);
      const q=this.buffer;
      while(q.length>=4){
        if(q[0]===3&&q[1]===85&&q[2]===85&&q[3]===0xc2){q.shift();if(q.length<4)return}
        if(q[0]!==85||q[1]!==85){
          // 只记录帧头，避免把迟到的纸卷 UID、序列号等载荷写进日志。
          this.log("RX  "+(phase||"指令通信")+" · "+(waiting?"等待 0x"+hex([waiting]):"无待答命令")+
            " · 通知 "+v.byteLength+" 字节 · 已缓存 "+buffered+" 字节 · 异常帧头 "+
            (phase?hex(q.slice(0,4)):"已省略"));
          throw Error("精臣回包帧头异常");
        }
        const length=q[3]+7;
        if(q.length<length)return;
        const b=q.splice(0,length),cmd=b[2],data=b.slice(4,-3);
        if(b[length-1]!==170||b[length-2]!==170||b.slice(2,-2).reduce((x,y)=>x^y,0)!==0)
          throw Error("精臣回包校验失败");
        if(cmd===0xd3&&[2,3].includes(data.length)){
          const row=readBE(data);
          this.log("RX  "+hex(b)+" · 行号 "+row);
          this.highRow=Math.max(this.highRow,row);continue;
        }
        if(cmd===0x1b){
          this.log("RX  0x1B · 纸卷信息 "+data.length+" 字节");
          // 可选读取超时后，迟到的 RFID 回包不能冒充其他命令的确认。
          if(this.pending?.expect!==cmd)continue;
        }else this.log("RX  "+hex(b));
        if(cmd===0xdb||cmd===0)throw Error("精臣打印机报错 0x"+hex([cmd])+" · "+hex(data));
        if(cmd===0xb3){
          // 0x1001 / 3.2 实测 B3 0B。0xE4 后轮询出现 00 01 00 00 00，
          // 此时仍须等页计数和进度，不以扩展位确认张数。
          this.lastStatus=hex(data);
          if(![4,8,10,11].includes(data.length)||data[2]>100||data[3]>100)
            throw Error("精臣页状态格式异常（0xB3 · "+data.length+" 字节）");
          if(data.length===10&&data[6])throw Error("精臣状态异常 "+data[6]);
          if(data.length===11&&data.slice(6).some((value,i)=>
            value!==0&&!(this.pending?.expect===0xb3&&i===1&&value===1)))
            throw Error("精臣 0xB3 扩展状态未识别 · "+hex(data.slice(6)));
          // 启动后的查询可以晚于 0x13 返回。只记录该状态，不能代替 0x14 确认纸张。
          if(this.pending?.expect!==0xb3)continue;
        }
        if(this.pending?.expect!==cmd||this.pending.done)throw Error("精臣意外应答 0x"+hex([cmd]));
        this.pending.done=true;
        this.pending.resolve(data);
      }
    }catch(err){this.fail(err)}
  }
  assertLive(){
    if(this.dead)throw this.reason;
    if(!b1Candidate(this.device)||!this.device.gatt.connected)throw Error("精臣蓝牙连接不可用");
  }
  async write(bytes){
    this.assertLive();
    const ch=this.notify;
    const sending=ch.properties.writeWithoutResponse&&ch.writeValueWithoutResponse?
      ch.writeValueWithoutResponse(bytes):ch.writeValueWithResponse(bytes);
    // 通知解析失败会主动断开 GATT，保留先发生的错误。
    try{await timed(sending,5000,"精臣写入")}
    catch(err){throw this.reason||err}
    this.assertLive();
  }
  async ask(cmd,args,expect,ms=4000,onWritten){
    this.assertLive();
    if(this.pending)throw Error("精臣上一条指令尚未完成");
    const b=niimFrame(cmd,args),out=cmd===0xc1?Uint8Array.of(3,...b):b;
    const p={expect};
    this.pending=p;
    const reply=new Promise((resolve,reject)=>{p.resolve=resolve;p.reject=reject});
    this.log("TX  "+hex(out));
    try{
      const writing=this.write(out).then(()=>{if(!this.dead)onWritten?.()});
      const [,result]=await timed(Promise.all([writing,reply]),ms,"精臣 0x"+hex([cmd])+" 等待应答");
      this.assertLive();return result;
    }finally{this.pending=null}
  }
  async open(){
    const d=this.device;
    if(this.dead)throw this.reason;
    if(!b1Candidate(d))throw Error("请选择精臣 B1 Pro");
    const server=await this.connectGatt("连接 B1 Pro");
    const svc=await timed(server.getPrimaryService(B1_SERVICE),5000,"查找精臣服务");
    this.assertLive();
    const ch=await timed(svc.getCharacteristic(B1_CHAR),5000,"查找精臣特征");
    this.assertLive();
    const props=ch.properties;
    if(!(props.notify||props.indicate)||!(props.writeWithoutResponse&&ch.writeValueWithoutResponse||props.write&&ch.writeValueWithResponse))
      throw Error("精臣蓝牙特征不匹配");
    this.notify=ch;ch.addEventListener("characteristicvaluechanged",this.receive);
    const subscribing=Date.now();
    this.log("GATT · 已找到精臣特征，开启通知");
    await timed(ch.startNotifications(),5000,"开启精臣通知");
    this.assertLive();
    this.log("GATT · 精臣通知已开启 · "+(Date.now()-subscribing)+" ms");
    const start=Date.now(),hello=await this.ask(0xc1,[1],0xc2);
    this.trace?.("首条 0xC1 · "+(Date.now()-start)+" ms");
    if(![1,2,3].includes(hello[0]))throw Error("精臣连接未确认");
    await sleep(200);
    const st=await this.ask(0xa5,[1],0xb5);
    const id=await this.ask(0x40,[8],0x48);
    if(id.length!==2||readBE(id)!==4097)throw Error("设备型号不是 B1 Pro（应为 0x1001，收到 "+hex(id)+"），已停止");
    if(st.length<13||st[11]!==3)throw Error("当前固件未确认兼容 B1 Pro 的打印协议");
    this.log("已识别 B1 Pro · 0x1001 · 版本字段 "+st[11]+"."+st[12]);
    this.verified=true;
  }
  async status(){
    if(!this.verified)throw Error("请先识别精臣型号");
    const h=await this.ask(0xdc,[4],0xd9);
    if(h.length!==13||h[4]>1||h[5]>1)throw Error("当前固件的上盖和纸张状态格式尚未验证");
    // 0x1001 的 13 字节 D9 载荷，h[2] 是电量。与独立查询 40/0A 的 4A 应答核对过。
    // 该机型直接报告百分比，不能把低电量 1–4 当成旧机型的四档电量。
    this.battery=h[2]<=100?h[2]:null;
    if(h[4])throw Error("精臣上盖未关好");
    if(h[5])throw Error("精臣未检测到标签纸");
    this.log("上盖闭合 · 已装纸"+(h[6]?"":" · 未识别纸卷标签"));
    return {lidClosed:true,paperInserted:true,tag:h[6]===1};
  }
  async inspectRoll(){
    const state=await this.status();
    if(!state.tag)return null;
    let written=false;
    try{
      const data=await this.ask(0x1a,[1],0x1b,2500,()=>{written=true});
      const roll=decodeRoll(data);
      if(!roll)this.log("纸卷信息无法解析，请手动核对尺寸");
      return roll;
    }catch(e){
      // 只有已写入、完全无回包才按不支持 RFID 处理。断联、残帧、校验错误仍中止。
      if(!(e instanceof BleTimeout&&written&&!this.buffer.length&&!this.dead))throw e;
      this.assertLive();
      this.rollTimedOut=true;
      this.log("读取纸卷超时，请手动核对尺寸");
      return null;
    }
  }
  async accepted(cmd,args,reply,wait,onWritten){
    const result=await this.ask(cmd,args,reply,wait,onWritten);
    // B1 Pro 3.2 的尺寸应答实测为 14 02 01 00。仅此命令兼容该完整载荷。
    if(cmd===0x13&&reply===0x14&&result.length===2&&result[0]===1&&result[1]===0)return;
    if(![0x21,0x23,1,0x13,0xe3,0xf3].includes(cmd)||result.length!==1||result[0]!==1)
      throw Error("精臣未确认指令 0x"+hex([cmd])+"（回复 "+(hex(result)||"空")+"）");
  }
  async printCopies(job,progress){
    if(job.profile!=="b1pro"||!job.rows.length||!this.verified)throw Error("精臣任务不匹配");
    // V4 的任务总页数和此页份数必须一致，整张点阵只上传一次。
    const n=job.copies;
    const fresh=await this.inspectRoll();
    checkJobRoll(job,fresh);
    guardStart(job);
    progress("B1 Pro 已识别，正在设置间隙纸和浓度…");
    await this.accepted(0x21,[3],0x31);
    await this.accepted(0x23,[1],0x33);
    this.assertLive();
    startSheet(job);
    await this.accepted(1,[n>>8,n&255,0,0,0,0,0,1,0],2);
    const query=niimFrame(0xa3,[1]);
    this.log("TX  "+hex(query)+" · 启动后查询页状态");
    await this.write(query);await sleep(35);
    const {w,h}=job.paper;
    await this.accepted(0x13,[h>>8,h&255,w>>8,w&255,n>>8,n&255,0,0,0,0,0,0,0],0x14);
    // 新图像尚未发送，复查期间到达的行号仍属上一批。
    this.highRow=-1;
    for(const [i,row] of job.rows.entries()){
      if(i%40===0)progress("精臣点阵 · "+(i+1)+" / "+job.rows.length+" 包");
      if(i===0){
        // 首次写入也可能在等待完成时断开，不能用已确认写入包数代替尝试状态。
        job.imageAttempted=true;
        checkpoint(job,"开始发送点阵");
      }
      this.rowPacket=i+1;
      await this.write(row);job.sent=i+1;
      await sleep(10);
    }
    this.assertLive();
    this.rowPacket=0;
    beginCommit(job);
    await this.accepted(0xe3,[1],0xe4,12000,()=>commitWritten(job));
    this.polling=true;
    checkpoint(job,"整批已提交，等待页数");
    progress("等待 B1 Pro 确认打印页数…");
    let deadline=Date.now()+25000,zeroReports=0;
    for(;;){
      const state=await this.ask(0xa3,[1],0xb3);
      const pages=readBE(state);
      if(state.length<4||pages>n||pages<job.completed)throw Error("精臣页计数异常");
      // 末页报到而打印、走纸进度均为零时，仅重新读取状态，绝不重送页面。
      if(pages===n&&!state[2]&&!state[3]){
        if(++zeroReports>=3||Date.now()>deadline)throw Error("精臣末页进度无法确认");
        await sleep(240);continue;
      }
      if(pages>job.completed){
        job.completed=pages;
        checkpoint(job,"页计数 "+pages+"/"+n+" · 打印 "+state[2]+"% · 走纸 "+state[3]+"%");
        deadline=Date.now()+25000;
        progress("B1 Pro 已确认 "+pages+" / "+n+" 张");
      }
      if(pages===n)break;
      if(Date.now()>deadline)throw Error("精臣未确认打印页数");
      await sleep(240);
    }
    this.polling=false;
    checkpoint(job,"等待结束应答 0xF4");
    await this.accepted(0xf3,[1],0xf4,5000);
    if(this.highRow>=0&&this.highRow!==h-1)throw Error("打印机行计数异常，标签可能不完整");
    job.started=false;
    clearCheckpoint(job);
  }
}
