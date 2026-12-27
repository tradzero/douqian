const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {createCanvas}=require('@napi-rs/canvas');
const html=fs.readFileSync("dist/豆签-双机试用版.html","utf8");
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join("\n");
const status=Buffer.from('7E5A16001003551104010000000000000000000000001806C422','hex');
// 09:31 的状态帧和此前同机型的 23 字节检查回复。
const checkStatus=Buffer.from('7E5A160010035511EA01000000000000000000000000FE06C422','hex');
const checkReply=Buffer.from('7E5A130010035512040000000000000400000000000000','hex');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const cases=['ok','2 blocks','status fragmented','command fragmented','all replies fragmented','post-write reply','command long','delay buffer','no ack','wrong data ack','bad sum','other device','busy','cover open','wrong opcode','late arrival','disconnected','cancel chooser','close confirm','disconnect confirm','manual disconnect','not supported','denied','no write','coalesced','empty','fail second chunk','system error','out of tape','overlap','lost before commit','finish timeout','starts busy','bad header','starts error','early answer','partial data ack','disconnect during check','wrong service','already connected','skip connect','unrecognized device ack','bad final','cutter'];
async function run(test){
 const batch=test.startsWith('batch');
 const probe=test.startsWith('check12 ')?test.slice(8):'';
 const initial=test.startsWith('check11 ')?test.slice(8):'';
 const calls=[],pageEvents={};
 let checks=0,locks=0,held=false;
 function make(id){
  const canvas=['preview','proof'].includes(id);
  const val=canvas?createCanvas(400,64):{};
  const attr=html.match(new RegExp('<[^>]+id="'+id+'"[^>]*>'))?.[0]||'';
  val.defaultValue=val.value=attr.match(/value="([^"]*)"/)?.[1]??'';
  return Object.assign(val,{open:false,disabled:false,checked:attr.includes(' checked'),style:{setProperty(){}},parentElement:{style:{}},dataset:{},children:[],setAttribute(k,v){this[k]=v},append(x){this.children.push(x)},replaceChildren(){this.children=[]},showModal(){this.open=true},close(){this.open=false}});
 }
 let parts=[],commands=[],rawPackets=[],listener={},notified=false,disconnected=0,requests=0,esc=false;
 const el={};const getElementById=id=>(el[id]??=make(id));
 getElementById('layouts').querySelectorAll=()=>[0,1,2].map(i=>({...make('lay'+i),querySelector:()=>make('preview')}));
 const document={getElementById,createElement:()=>make('temp'),querySelector:()=>make('tape')};
 const events={addEventListener(k,f){listener[k]=f},removeEventListener(k,f){if(listener[k]===f)delete listener[k]}};
 const emit=chunk=>{const arr=Buffer.concat([Buffer.from('junk'),chunk,Buffer.from('junk')]);listener.characteristicvaluechanged?.({target:{value:new DataView(arr.buffer,arr.byteOffset+4,chunk.length)}})};
 const notify={...events,properties:{notify:true},async startNotifications(){if(test==='denied')throw Error('denied');notified=true}};
 let readings=0;
 const writer={properties:{write:test!=='no write'},async writeValueWithResponse(arr){
  assert(notified);
  assert([16,128].includes(arr.length));
  let pkt=Buffer.from(arr),data=pkt.length===128,resp;
  if(data){
   parts.push(pkt);
   if(test==='early answer'&&parts.length===1)emit(Buffer.from('7E5A040010045506','hex'));
   if(test==='disconnected'&&parts.length===1){gatt.connected=false;listener.gattserverdisconnected();return}
   if(test==='fail second chunk'&&parts.length===2)throw Error('write failed');
   if(parts.length<4)return;
   pkt=Buffer.concat(parts);parts=[];
  }
  const op=pkt[7];
  if(op===0x11)assert.equal(pkt.toString('hex'),'7e5a0c001001aa110100000100000000');
  if(data)assert.equal(pkt.length,512);
  rawPackets.push(pkt);
  commands.push(op);
  if(probe||initial)calls.push([op,disconnected,held]);
  if(initial==='11 then 12'&&op===0x12)return;
  if(initial==='12 then 11'&&op===0x12&&disconnected===1)return;
  const starts=commands.filter(x=>x===0x13).length;
  if(test==='batch hidden before'&&op===0x12)document.hidden=true;
  if(test==='batch hidden after'&&op===0x10){
    document.hidden=true;pageEvents.visibilitychange();document.hidden=false;
  }
  if(test==='batch unknown'&&starts===2&&op===0x10)return;
  if(test==='batch second block'&&op===0x10&&commands.filter(c=>c===0x10).length===2)return;
  if(test==='batch second block'&&op===0x10&&commands.filter(c=>c===0x10).length===1)assert(el.runBar.hidden===false);
  if(test==='empty control'&&op===0x12){emit(Buffer.from('7E5A0600100355120000','hex'));return}
  if(probe&&op===0x12){
    checks++;
    assert.equal(pkt.toString('hex'),'7e5a0c001001aa120100000100000000');
    if(probe==='silent'||(probe==='second sheet'&&starts===1))return;
    if(probe==='write hangs')return new Promise(()=>{});
    if(probe==='early notify'){emit(checkReply);return new Promise(()=>{})}
    if(probe==='partial'){emit(checkReply.subarray(0,12));return}
    if(probe==='bad checksum'){const bad=Buffer.from(checkReply);bad[8]^=1;emit(bad);return}
    if(probe==='drop'){gatt.connected=false;listener.gattserverdisconnected();return}
    if(probe==='stop'){el.stopBatch.onclick();return}
    if(probe==='background'){document.hidden=true;return}
    if(checks===1&&['recover','retry busy','retry stop','retry hidden','leave','recover without locks','stale'].includes(probe))return;
    if(probe==='retry stop')el.stopBatch.onclick();
    if(probe==='retry hidden')document.hidden=true;
    emit(checkReply);return;
  }
  if(probe==='start timeout'&&op===0x13)return;
  if(probe==='commit timeout'&&op===0x10)return;
  if(test==='batch stop'&&starts===1&&op===6&&!el.stopBatch.disabled){
    assert(!el.stopBatch.hidden&&el.save.hidden);
    el.stopBatch.onclick();assert(el.stopBatch.disabled);
  }
  if(test==='batch drop'&&starts===2&&op===7){
    gatt.connected=false;listener.gattserverdisconnected();return;
  }
  if(op===0x11){
   readings++;resp=Buffer.from(probe?checkStatus:status);
   function flag(i,mask){resp[i]|=mask;resp.writeUInt16LE(resp.subarray(10).reduce((s,b)=>s+b,0),8)}
   if(initial){
     if(initial.startsWith('select ')&&(readings===1||initial==='select silent'))return;
     if(initial==='second sheet'&&readings===6)return;
     if(initial==='post check'&&readings===3)return;
     if(initial==='finish'&&readings===5)return;
     if(readings===2&&!initial.startsWith('select ')&&!['second sheet','post check','finish','12 then 11'].includes(initial)){
       if(initial==='hang')return new Promise(()=>{});
       if(initial==='partial')emit(resp.subarray(0,8));
       if(initial==='stop')el.stopBatch.onclick();
       if(initial==='hidden')document.hidden=true;
       return;
     }
     if(readings===3){
       if(['silent','12 then 11'].includes(initial))return;
       if(initial==='busy')flag(16,64);
       if(initial==='no tape')flag(14,4);
     }
   }
   if(probe==='retry busy'&&readings===3)flag(16,64);
   if(probe==='stale'&&readings===3){emit(checkReply);return}
   if(probe==='post status timeout'&&readings===3)return;
   if(test==='cover open')flag(16,8);
   if(test==='cutter')flag(17,2);
   if(test==='busy')flag(16,64);
   if(test==='starts busy'&&readings===3)flag(16,64);
   if(test==='out of tape'&&readings===4)flag(14,4);
   if(test==='batch empty'&&readings===6)flag(14,4);
   if(test==='batch wait'&&readings===5)flag(16,64);
   if(test==='batch commit'&&readings===9)resp[8]^=1;
   if(test==='system error')flag(15,2);
   if(test==='starts error'&&readings===2)flag(17,1);
   if(test==='bad sum')resp[25]^=1;
   if(test==='bad header')resp[0]=0x6d;
   if(test==='bad final'&&readings===5)resp[8]=0x2;
   if(test==='finish timeout'&&readings>=5)flag(16,64);
   if(test==='delay buffer'&&readings===4)flag(14,1);
   if(test==='ok'&&readings===5)flag(16,64);
   if(test==='coalesced')resp=Buffer.concat([resp,resp]);
   if(test==='disconnect during check'&&readings===3){gatt.connected=false;listener.gattserverdisconnected();return}
  }else if(data){
   if(test==='no ack')return;
   resp=Buffer.from('7E5A040010045500','hex');resp[7]=op;
   if(test==='23 byte ack'||test==='corrupt second ack'){
    resp=Buffer.from('7E5A130010035506440000000000000440000000000000','hex');
    resp[7]=op;
    if(test==='corrupt second ack'&&pkt[10]===1)resp[8]^=1;
   }
   if(test==='wrong data ack')resp[7]=7;
   if(test==='partial data ack')resp=resp.subarray(0,6);
   if(test==='unrecognized device ack')resp[7]=0x15;
  }else{
   resp=Buffer.from(checkReply);resp[7]=op;
   if(test==='command long'){resp=Buffer.from(status);resp[7]=op}
   if(test==='wrong opcode')resp[7]=0x99;
  }
  if(test==='late arrival'&&op===0x13){setTimeout(()=>emit(resp),70);return}
  if(test==='lost before commit'&&op===6&&pkt[10]===6){
    setTimeout(()=>{gatt.connected=false;listener.gattserverdisconnected?.()},0);
  }
  if(test==='all replies fragmented'||(test==='status fragmented'&&op===0x11)||(test==='command fragmented'&&op!==0x11)){
   for(let i=0;i<resp.length;i++)emit(resp.slice(i,i+1));
  } else if(test==='post-write reply')setTimeout(()=>emit(resp),0);
  else emit(resp);
 }};
 const service={async getCharacteristic(id){if(id===0xffe1)return notify;assert.equal(id,0xffe9);return writer}};
 const gatt={connected:test==='already connected',async connect(){this.connected=true;return this},async getPrimaryService(id){assert.equal(id,'0000e0ff-3c17-d293-8e48-14fe2e4da212');if(test==='wrong service')throw Error('not found');return service},disconnect(){this.connected=false;notified=false;disconnected++}};
 const d={...events,name:test==='other device'?'Other':"LP0034B0000111122   ",gatt};
 const bluetooth={async requestDevice(opts){assert.equal(opts.filters[0].namePrefix,'LP0034B');assert.equal(opts.filters[0].services[0],0xfee7);assert.equal(opts.optionalServices[0],'0000e0ff-3c17-d293-8e48-14fe2e4da212');requests++;if(test==='cancel chooser')throw Object.assign(Error('cancelled'),{name:'NotFoundError'});return d}};
 const store=new Map();
 const ctx={window:{addEventListener(k,f){pageEvents[k]=f},isSecureContext:true},navigator:test==='not supported'?{}:{bluetooth},document,clearTimeout,
   location:{protocol:'file:',pathname:'/unit.html'},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
   setTimeout(f,d){
     if(d===600&&probe==='leave')pageEvents.pagehide();
     return setTimeout(f,d>2000?45:0);
   }};
 if((probe||initial)&&probe!=='recover without locks'){
   ctx.navigator.locks={async request(name,settings,action){
     assert(settings.ifAvailable);assert(!held);locks++;held=true;
     try{return await action({name})}finally{held=false}
   }};
 }
 vm.runInNewContext(scripts,ctx);
 require('./sample.cjs')(ctx,true);
 assert(!commands.length&&!requests);
 assert.equal(el.copies.value,"1");assert(el.copiesMinus.disabled);
 if(test==='quantity'){
   for(const bad of ['', '0','-1','3.5','1e1','100','NaN']){
     el.copies.value=bad;el.copies.oninput();assert(el.print.disabled);
     assert(!el.save.disabled&&!el.savePage.disabled);
     await el.print.onclick();assert(!requests);assert.equal(el.copies['aria-invalid'],'true');
   }
   el.copies.value="99";el.copies.oninput();el.copiesPlus.onclick();
   assert.equal(el.copies.value,'99');assert(el.copiesPlus.disabled&&!el.print.disabled);
   el.copiesMinus.onclick();assert.equal(el.copies.value,'98');
   vm.runInContext('detachCard(true)',ctx);
   await el.newCard.onclick();assert.equal(el.copies.value,'1');assert(!el.bean.value&&el.print.disabled);
   el.copiesPlus.onclick();el.b1Switch.onclick();assert.equal(el.copies.value,'1');
   el.copiesPlus.onclick();el.lpSwitch.onclick();assert.equal(el.copies.value,'1');return;
 }
 el.length.value=probe||initial?'55':test==='batch second block'?'56':test==='2 blocks'||test==='batch long'?'100':'50';el.length.oninput();
 if(batch){
   el.copiesPlus.onclick();el.copiesPlus.onclick();
   assert.equal(el.printText.textContent,'打印 3 张');
 }
 assert(!el.save.disabled);assert.equal(el.preview.width,Number(el.length.value)*8);

 if(probe||initial)el.copiesPlus.onclick();
 if(test==='not supported'){assert(el.connect.disabled&&el.print.disabled);return}
 if(test==='empty'){el.bean.value='';el.fields.oninput();assert(el.print.disabled&&el.save.disabled);return}

 const skipConnect=test==='skip connect';
 if(!skipConnect)await Promise.all([el.connect.onclick(),el.connect.onclick()]);
 if(initial.startsWith('select ')){
   assert.deepEqual(commands,[0x11,0x11]);assert.equal(locks,1);assert.equal(requests,1);
   assert.equal(disconnected,2);assert(!gatt.connected);
   assert.equal(el.message.dataset.state,initial==='select silent'?'error':'ok');return;
 }
 if(['other device','cancel chooser','denied','no write','already connected','wrong service'].includes(test)){
  assert.deepEqual(commands,[]);if(test==='already connected')assert(!disconnected);return;
 }
 if(!skipConnect)assert.deepEqual(commands,[0x11]);
 if(['busy','cover open','system error','cutter','bad sum','bad header','coalesced'].includes(test)){assert.equal(el.message.dataset.state,'error');assert(!gatt.connected);return}
 if(test==='manual disconnect'){await el.connect.onclick();assert.equal(disconnected,1);return}
 await Promise.all([el.print.onclick(),el.print.onclick()]);
 assert.equal(requests,1);assert(el.confirmPrint.open,el.message.textContent);
 if(probe)assert.equal(el.sendText.textContent,"确认打印 2 张");
 if(batch){
   assert(el.copies.disabled&&el.copiesPlus.disabled&&el.copiesMinus.disabled);
   assert.equal(el.printModel.textContent,"硕方 LP5125BT Plus");
   assert.match(el.spec.textContent,/× 12 mm · 3 张$/);
   assert.equal(el.sendText.textContent,"确认打印 3 张");
   assert.match(el.spec.textContent,/3 张/);assert.match(el.paperHint.textContent,/逐张/);
   if(test==='batch cancel'){
     el.cancel.onclick();await el.send.onclick();assert(!el.copies.disabled);
     assert.equal(el.copies.value,"3");assert.deepEqual(commands,[0x11]);return;
   }
   el.copies.value="8"; // 修改表单值不得更改已确认的份数
 }
 assert.deepEqual(commands,[0x11]);
 if(test==='close confirm'){el.cancel.onclick();await el.send.onclick();assert.deepEqual(commands,[0x11]);return}
 assert(!gatt.connected);assert(!listener.gattserverdisconnected);assert.equal(disconnected,1);
 if(test==='disconnect confirm'){
  gatt.connect=async()=>{throw Object.assign(Error('Unsupported device.'),{name:'NetworkError'})};
  await el.send.onclick();assert.deepEqual(commands,[0x11]);assert.match(el.message.textContent,/经典蓝牙/);return
 }
 const first=el.send.onclick();
 assert(el.fields.disabled&&el.print.disabled&&el.send.disabled);
 await Promise.all([first,el.send.onclick(),el.print.onclick()]);
 assert(!el.fields.disabled);
 assert(!commands.includes(0x14)&&!commands.includes(0x18));
 if(test==='empty control'||test==='command long'||test==='batch hidden before'){
   assert.equal(el.message.dataset.state,'error');
   assert(!commands.includes(0x13)&&!commands.includes(0x10));assert.equal(store.size,0);return;
 }
 if(test==='batch hidden after'){
   assert.equal(commands.filter(c=>c===0x13).length,1);assert.equal(commands.filter(c=>c===0x10).length,1);
   assert.equal(store.size,0);assert.match(el.message.textContent,/未启动 2 张/);return;
 }
 if(['batch unknown','batch second block'].includes(test)){
   assert.equal(store.size,1);
   const record=[...store.values()][0];
   assert(!record.includes('Pincle')&&!record.includes('LP0034B'));
   assert.match(record,test==='batch unknown'?/第 2 张结果未知，未启动 1 张/:/已应答 1 \/ 2 块/);
   assert.match(record,/写入完成，等待设备应答/);
   const count=commands.length;
   assert.equal(el.printText.textContent,'打印 1 张');
   await el.print.onclick();assert(el.confirmPrint.open);assert(!el.previousResult.hidden);
   assert.match(el.previousResult.textContent,/上次任务/);
   el.cancel.onclick();await el.send.onclick();
   assert.equal(store.size,1);assert.deepEqual(commands.slice(count),[0x11]);assert.equal(requests,2);return;
 }
 if(initial){
   const retried=['recover','silent','busy','no tape','11 then 12','12 then 11'].includes(initial);
   const count=op=>commands.filter(x=>x===op).length;
   assert.equal(locks,2);assert(!held&&!gatt.connected);assert(calls.every(c=>c[2]));
   assert.equal(requests,1);assert.equal(disconnected,retried?3:2);
   assert.equal(el.message.dataset.state,initial==='recover'?'ok':'error',el.log.textContent);
   if(initial==='recover'){
     const sheet=[0x11,0x12,0x11,0x13,0x11,0x5a,6,7,6,7,6,7,6,7,0x10,0x11];
     assert.deepEqual(commands,[0x11,0x11,...sheet,...sheet]);
     assert.match(el.log.textContent,/首次状态查询未收到回复/);
     assert.deepEqual(calls.slice(0,3).map(c=>c[1]),[0,1,2]);
   }else if(initial==='second sheet'||initial==='finish'){
     assert.equal(count(0x13),1);assert.equal(count(0x10),1);
     assert.equal(count(0x12),1);assert(!retried);
   }else{
     assert(!commands.some(op=>![0x11,0x12].includes(op)));
     assert.equal(count(0x12),['11 then 12','12 then 11','post check'].includes(initial)?1:0);
     assert.match(el.message.textContent,/已完成 0 \/ 2 张/);
   }
   if(initial==='partial')assert.match(el.message.textContent,/已收 8 字节/);
   if(initial==='hang')assert.match(el.message.textContent,/写入未确认/);
   if(initial==='silent')assert.deepEqual(commands,[0x11,0x11,0x11]);
   return;
 }
 if(probe){
   const count=op=>commands.filter(x=>x===op).length;
   const recover=['recover','recover without locks'].includes(probe);
   const retry=recover||['silent','retry busy','retry stop','retry hidden','stale'].includes(probe);
   assert.match(el.log.textContent,/EA 01 .* FE 06 C4 22/);
   assert.equal(el.copies.value,'1');assert(!gatt.connected);assert(!held);
   assert.equal(requests,1);assert.equal(locks,probe==='recover without locks'?0:2);
   assert(calls.every(([op,n,lock])=>lock===(probe!=='recover without locks')));
   assert.equal(disconnected,probe==='drop'?1:retry?3:2,probe+' '+el.log.textContent);
   assert.equal(el.message.dataset.state,recover?'ok':'error',probe+' '+el.log.textContent);
   assert.deepEqual(commands.slice(0,3),[0x11,0x11,0x12]);
   if(retry)assert.deepEqual(calls.slice(1,4).map(c=>c.slice(0,2)),[[0x11,1],[0x12,1],[0x11,2]]);
   if(recover){
     const page=[0x11,0x12,0x11,0x13,0x11,0x5a,6,7,6,7,6,7,6,7,0x10,0x11];
     assert.deepEqual(commands,[0x11,0x11,0x12,...page,...page]);
     assert.match(el.log.textContent,/重连同一台打印机复查一次/);
     assert.match(el.message.textContent,/已提交 2 张/);
   }else if(probe==='second sheet'){
     assert.equal(count(0x12),2);assert.equal(count(0x13),1);assert.equal(count(0x10),1);
     assert.match(el.message.textContent,/已完成 1 \/ 2 张.*第 2 张尚未开始/);
   }else if(probe==='start timeout'||probe==='commit timeout'){
     assert.equal(count(0x13),1);assert.equal(count(0x12),1);assert.equal(count(0x10),probe==='commit timeout'?1:0);
   }else{
     assert.equal(count(0x13),0);assert.equal(count(0x5a),0);assert.equal(count(0x10),0);
     assert.match(el.message.textContent,/已完成 0 \/ 2 张/);
     assert.equal(checks,['silent','retry stop','retry hidden'].includes(probe)?2:1);
   }
   if(probe==='silent')assert.match(el.message.textContent,/FFE9 写入已确认，FFE1 未收到回复/);
   if(probe==='partial')assert.match(el.message.textContent,/回复不完整，已收 12 字节/);
   if(probe==='write hangs'||probe==='early notify')assert.match(el.message.textContent,/FFE9 写入未确认/);
   if(probe==='bad checksum')assert.match(el.message.textContent,/校验值不匹配/);
   if(probe==='stale')assert.match(el.message.textContent,/回显不匹配/);
   if(probe==='retry busy')assert.match(el.message.textContent,/正在工作/);
   return;
 }
 if(batch){
   const count=op=>commands.filter(x=>x===op).length;
   assert.equal(el.copies.value,'1');assert(el.stopBatch.hidden&&!el.save.hidden&&!el.copies.disabled);
   assert.equal(el.printText.textContent,'打印 1 张');assert(!gatt.connected);
   // 设备主动断开时无需再次调用 gatt.disconnect()。
   assert.equal(disconnected,test==='batch drop'?1:2);
   if(['batch drop','batch empty','batch commit'].includes(test)){
     assert.equal(el.message.dataset.state,'error');if(test==='batch empty')assert.match(el.message.textContent,/已完成 1 \/ 3 张/);
     else assert.match(el.message.textContent,/已确认 1 张，第 2 张结果未知，未启动 1 张/);
     assert.equal(count(0x13),test==='batch empty'?1:2);
     assert.equal(count(0x10),test==='batch commit'?2:1);
     if(test==='batch drop')assert.match(el.message.textContent,/已收到 1 \/ 7 个图像包应答。尚未提交/);
     if(test==='batch empty')assert.match(el.message.textContent,/第 2 张尚未开始/);
     if(test==='batch commit')assert.match(el.message.textContent,/请先检查出纸/);
     return;
   }
   assert.equal(el.message.dataset.state,'ok',el.message.textContent);
   const copies=test==='batch stop'?1:3,blocks=test==='batch long'?2:1;
   assert.equal(count(0x13),copies);assert.equal(count(0x10),copies*blocks);
   assert.equal(count(0x5a),copies*blocks);
   if(test==='batch stop')assert.match(el.message.textContent,/停止连打，已完成 1 \/ 3/);
   else assert.match(el.message.textContent,/已提交 3 张/);
   if(blocks===1){
     const single=[0x11,0x12,0x11,0x13,0x11,0x5a,6,7,6,7,6,7,6,0x10,0x11];
     const expected=[0x11,...Array(copies).fill(single).flat()];
     if(test==='batch wait')expected.splice(16,0,0x11);
     assert.deepEqual(commands,expected);
   }
   const payload=rawPackets.filter(x=>x.length===512);
   assert.equal(payload.length,7*copies*blocks);
   for(let i=7*blocks;i<payload.length;i++)assert.deepEqual(payload[i],payload[i%(7*blocks)]);
   return;
 }
 assert(commands.filter(x=>x===0x13).length<=1);
 const success=['ok','2 blocks','status fragmented','command fragmented','all replies fragmented','post-write reply','delay buffer','overlap','skip connect','23 byte ack'].includes(test);
 const version=el.log.textContent.match(/任务摘要\n.*豆签 v([\d.]+) · /)?.[1];
 assert.equal(version,vm.runInContext("APP_VERSION",ctx));
 if(test==='corrupt second ack'){
   assert.match(el.message.textContent,/校验值不匹配/);
   assert.match(el.message.textContent,/已收到 1 \/ 7 个图像包应答/);
   assert.match(el.message.textContent,/尚未提交图像/);
   assert.match(el.message.textContent,/【取消】/);
   assert.equal(commands.at(-1),7);
 }
 if(test==='bad final')assert.match(el.message.textContent,/请先检查出纸/);
 if(success){
   assert.equal(el.message.dataset.state,'ok',el.message.textContent);
   const small=[0x11,0x11,0x12,0x11,0x13,0x11,0x5a,6,7,6,7,6,7,6,0x10,0x11];
   if(test==='ok')small.push(0x11);
   if(test==='delay buffer')small.splice(6,0,0x11);
   if(test!=='2 blocks')assert.deepEqual(commands,small);
   else {assert.equal(commands.filter(x=>x===0x10).length,2);assert.equal(commands.filter(x=>x===0x5a).length,2)}
   assert.equal(rawPackets.filter(x=>x.length===512).length,test==='2 blocks'?14:7);
   assert.equal(disconnected,2);assert(!gatt.connected);await el.connect.onclick();assert.equal(disconnected,2);
 }else{
   assert.equal(el.message.dataset.state,'error',test);assert(!gatt.connected);
   if(!['finish timeout','bad final'].includes(test))assert(!commands.includes(0x10));
   if(['wrong opcode','disconnect during check','starts busy','starts error'].includes(test))assert(!commands.includes(0x13));
   if(['out of tape','late arrival'].includes(test))assert(!commands.includes(0x5a));
   if(['no ack','wrong data ack','partial data ack','unrecognized device ack'].includes(test))assert.equal(commands.at(-1),6);
 }
}
cases.push('23 byte ack','corrupt second ack');
cases.push('empty control','batch hidden before','batch hidden after','batch unknown','batch second block');
cases.push(...['select recover','select silent','recover','silent','partial','hang','busy','no tape','stop','hidden','11 then 12','12 then 11','post check','finish','second sheet'].map(x=>'check11 '+x));
cases.push('quantity','batch','batch long','batch cancel','batch wait','batch stop','batch drop','batch empty','batch commit');
cases.push(...['recover','recover without locks','silent','write hangs','early notify','partial','bad checksum','drop','stop','background','leave','retry busy','retry stop','retry hidden','stale','post status timeout','start timeout','commit timeout','second sheet'].map(t=>'check12 '+t));
(async()=>{for(const t of cases){await run(t);console.log('PASS',t)}console.log(cases.length,'scenarios passed')})().catch(e=>{console.error(e);process.exit(1)})
