const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs');
const {createCanvas,GlobalFonts}=require('@napi-rs/canvas');
GlobalFonts.setAlias('Hiragino Sans GB','PingFang SC');
fs.mkdirSync('test-results/b1',{recursive:true});
const html=fs.readFileSync('dist/豆签-双机试用版.html','utf8');
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
const svc='e7810a71-73ae-499d-8c15-faa9aef0c3f2',characteristic='bef8d6c9-9c21-4c9e-b632-bd58c1009f9f';
function send(cmd,values){
 const b=[cmd,values.length,...values];return Buffer.from([85,85,...b,b.reduce((a,b)=>a^b,0),170,170]);
}
// 合成序列号、UID 和计数。商品码对应已核对的 40 × 30 mm 规格。
function rollReply(code='6971501227750',used=1,capacity=230,type=1){
 const serial=Buffer.from('TEST_SERIAL_0001');
 return send(0x1b,[1,2,3,4,5,6,7,8,code.length,...Buffer.from(code),serial.length,...serial,
   1,20,used>>8,used&255,type,...(capacity===null?[]:[capacity>>8,capacity&255])]);
}
async function run(test){
 const session=test.startsWith('session ')?test.slice(8):'';
 const rowTest=test.startsWith('row ');
 const double=test.startsWith('double ');
 const tagged=!!session||test.startsWith('roll ')||test==='batch roll'||test.startsWith('size ack')||rowTest||double;
 const size=({'40x30':'40x30','custom':'37x33','maximum':'50x350'})[test]||(tagged?'40x30':test.endsWith('tall')?'50x70':'50x30');
 const [W,H]=({'40x30':[472,354],'37x33':[437,390],'50x30':[576,354],'50x70':[576,827],'50x350':[576,4134]})[size];
 const el={},hist=[],handlers={},pageEvents={};
 const status11=Buffer.from('5555B30B000064000C1B0000000000CBAAAA','hex');
 // 40 × 30 mm 单张实机回包。进度先报 100%，再变为 4%，直到最后一帧页数才变成 1。
 const replay=test==='row zeros';
 const reports=[
   '5555b30b000064000b40000100000096aaaa','5555b30b000064000b40000100000096aaaa',
   '5555b30b000004000b410001000000f7aaaa','5555b30b00002c000ba6000100000038aaaa',
   '5555b30b000055000c020001000000e2aaaa',...Array(3).fill('5555b30b000064000c1a0001000000cbaaaa'),
   '5555b30b000164000c1a0000000000cbaaaa'
 ];
 const delayed=['B3 before 14','40x30','no 14','split B3','batch B3'].includes(test)||test.startsWith('size ack')||rowTest||double;
 const batch=test.startsWith('batch'),copies=double||session==='fast'?2:test==='batch 99'?99:batch?3:1;
 let poll=0;
 let pages=0,clock=0;
 const make=(id)=>{
   const tag=html.match(new RegExp('<[^>]+id="'+id+'"[^>]*>'))?.[0]||'';
   const v=id==='stock'?size:tag.match(/value="([^"]*)"/)?.[1]||'';
   return Object.assign(['preview','proof','pasteProof','canvas'].includes(id)?createCanvas(440,64):{},
   {id,value:v,defaultValue:v,checked:false,dataset:{},style:{setProperty(){}},parentElement:{style:{}},open:false,
    showModal(){this.open=true},close(){this.open=false},setAttribute(k,v){this[k]=v},
    children:[],replaceChildren(){this.children=[]},append(...args){this.children.push(...args)}})
 };
 const get=id=>el[id]??=make(id);
 const layouts=[0,1,2].map(()=>{const canvas=make('canvas');return {...make('layout'),querySelector:s=>s==='canvas'?canvas:{}}});
 get('layouts').querySelectorAll=()=>layouts;
 const event={addEventListener(k,f){handlers[k]=f},removeEventListener(k){delete handlers[k]}};
 const rx=b=>handlers.characteristicvaluechanged({target:{value:new DataView(b.buffer,b.byteOffset,b.byteLength)}});
 let opens=0,requests=0,inspections=0,notifications=0,finished=false,got=0;const pixels=[];
 let battery=100;
 const writer={...event,properties:{notify:true,writeWithoutResponse:true},async startNotifications(){
   notifications++;
   if(session==='fast'&&notifications>1)return new Promise(()=>{});
   if(session==='notify timeout')return new Promise(()=>{});
 },async writeValueWithoutResponse(bytes){
   let b=Buffer.from(bytes);if(b[0]===3){assert.equal(b.toString('hex'),'035555c10101c1aaaa');b=b.subarray(1)}
   assert.equal(b.readUInt16BE(0),0x5555);assert.equal(b.readUInt16BE(b.length-2),0xaaaa);
   assert.equal(b.subarray(2,-2).reduce((a,x)=>a^x,0),0);
   const c=b[2],data=b.subarray(4,-3);assert.equal(data.length,b[3]);hist.push(c);
   let reply;
   if(c===193)reply=send(194,[3]);
   else if(c===165)reply=send(181,[...Array(11).fill(0),test==='bad protocol'?2:3,2]);
   else if(c===64){
      assert.equal(data.toString('hex'),'08');
      if(test==='timeout')return;
      reply=send(72,[16,test==='B1'||(test==='swap'&&opens===2)?0:1]);
      if(test==='bad crc')reply[6]^=1;
   }else if(c===220){
     inspections++;
     assert.equal(data[0],4);
     if(session==='two jobs'&&inspections===3)rx(send(0xd3,[1,97,1]));
     if(session==='status timeout'&&inspections===2)return;
     reply=send(217,test==='new firmware'?[1,2]:[0x1f,0x50,battery,0x48,test==='open'?1:0,test==='paper'?1:0,tagged&&!(test==='roll lost'&&inspections===2)?1:0,0,0,0,0,0,0]);
   }else if(c===0x1a){
     assert.equal(data.toString('hex'),'01');assert(tagged);
     reply=rollReply();
     if(test==='roll unknown'||test==='roll swap'&&inspections===2)reply=rollReply('UNKNOWN-CODE');
     if(test==='roll capacity absent')reply=rollReply('TEST',1,null);
     if(test==='roll short')reply=send(0x1b,[0]);
     if(test==='roll no reply'||test==='roll timeout after'&&inspections===2)return;
     if(test==='roll partial'){rx(reply.subarray(0,9));return}
     if(test==='roll checksum')reply[8]^=1;
     if(test==='roll invalid')reply=send(0x1b,[...Array(8).fill(1),250,...Array(7).fill(0)]);
     if(test==='roll unsupported')reply=rollReply('TEST',1,230,3);
     if(test==='roll low'||test==='roll became low'&&inspections===2)reply=rollReply(undefined,230);
     if(test==='roll refresh'&&inspections===2)reply=rollReply(undefined,9);
     if(test==='roll split'){rx(reply.subarray(0,17));reply=reply.subarray(17)}
   }else if(c===33||c===35){assert.equal(data[0],c===33?3:1);reply=send(c+16,[1])}
   else if(c===1){assert.deepEqual([...data],[0,copies,0,0,0,0,0,1,0]);reply=send(2,[test==='refused'?0:1])}
   else if(c===0xa3){
     if(!finished&&delayed)return;
     if(finished){
       if(batch)assert(el.stopBatch.hidden!==false);
       if(pages===1&&test==='batch drop'){gatt.connected=false;handlers.gattserverdisconnected();return}
       if(pages===1&&test==='batch stall')clock+=26000;
       else if(pages===1&&test==='batch back')pages=0;
       else if(test==='batch excess')pages=copies+1;
       else pages++;
       if(test==='batch slow')clock+=19000;
     }
     reply=send(0xb3,[0,pages,finished?100:0,finished?100:0]);
     if(finished&&delayed)reply=send(0xb3,[0,pages,100,100,12,27,0,0,0,0,0]);
     if(finished&&replay){
       reply=Buffer.from(reports.shift(),'hex');
       pages=reply.readUInt16BE(4);
     }
     if(finished&&double){
       // 双张实测到第 3 个状态为止。后续通知、页计数及异常为模拟输入。
       poll++;
       if(poll<=3){
         pages=0;
         reply=Buffer.from(poll===3?'5555b30b000004000b660001000000d0aaaa':'5555b30b000064000b660001000000b0aaaa','hex');
       }
       if(poll===3){
         if(test==='double between')setTimeout(()=>rx(Buffer.alloc(4)),0);
         if(test==='double resolved'){rx(reply);rx(Buffer.alloc(4));return}
         if(test==='double during')rx(Buffer.alloc(4));
         if(test==='double split'){
           reply=send(0xb3,[0,0,0,0,11,102,0,1,0,0,0]);
           rx(reply.subarray(0,4));rx(reply.subarray(4,8));reply=reply.subarray(8);
         }
         if(test==='double unknown'){rx(Buffer.from([0,0,0,9]));return}
         if(test==='double joined')reply=Buffer.concat([reply,Buffer.alloc(4)]);
         if(test==='double timeout'){rx(Buffer.alloc(4));return}
       }
     }
     if(finished&&test.startsWith('poll ')&&hist.filter(cmd=>cmd===0xa3).length===2){
       pages=0;
       reply=Buffer.from('5555b30b000000000b400001000000f2aaaa','hex');
       if(test==='poll unknown')reply=send(0xb3,[0,0,0,0,11,64,0,2,0,0,0]);
       if(test==='poll error')reply=send(0xb3,[0,0,0,0,11,64,1,1,0,0,0]);
       if(test==='poll timeout')clock+=26000;
     }
     if(!finished&&test==='B3 early flag')reply=send(0xb3,[0,0,0,0,11,64,0,1,0,0,0]);
     if(test==='B3 invalid progress')reply=send(0xb3,[0,0,101,0,12,27,0,0,0,0,0]);
     if(test==='B3 unknown length')reply=send(0xb3,[0,0,100,0,0]);
     if(test==='B3 error')reply=send(0xb3,[0,0,100,0,12,27,1,0,0,0,0]);
     if(test==='B3 bad checksum'){reply=Buffer.from(status11);reply[15]^=1}
   }
   else if(c===0x13){
     assert.equal(data.readUInt16BE(0),H);assert.equal(data.readUInt16BE(2),W);assert.equal(data.readUInt16BE(4),copies);assert.equal(data.length,13);
     reply=send(test==='printer error'?0xdb:0x14,[1]);
     // 回放 40 × 30 mm 实机应答，使用测试豆单生成点阵。
     if(test.startsWith('size ack')||rowTest||double){
       assert.equal(b.toString('hex'),double?'5555130d016201d8000200000000000000a6aaaa':'5555130d016201d8000100000000000000a5aaaa');
       const status=replay||double?status11:Buffer.from('5555b30b000000000c1b0000000000afaaaa','hex');
       reply=Buffer.from('55551402010017aaaa','hex');
       if(test==='size ack negative')reply=send(0x14,[0,0]);
       if(test==='size ack flag')reply=send(0x14,[1,1]);
       if(test==='size ack long')reply=send(0x14,[1,0,0]);
       if(test==='size ack corrupt')reply[6]^=1;
       if(test==='size ack split'){
         rx(Buffer.concat([status,reply.subarray(0,5)]));reply=reply.subarray(5);
       }else if(test==='size ack coalesced')reply=Buffer.concat([status,reply]);
       else rx(status);
     }else if(delayed){
       if(test==='no 14'){rx(status11);return}
       if(test==='split B3'){rx(status11.subarray(0,7));reply=Buffer.concat([status11.subarray(7),reply])}
       else rx(status11);
     }
   }
   else if(c===0x84||c===0x85){
    if(test==='disconnect'){gatt.connected=false;handlers.gattserverdisconnected();return}
    if(session==='background print'&&!got){
      env.document.hidden=true;pageEvents.visibilitychange();
      assert(gatt.connected);assert(held);assert.equal(idleTimers.size,0);
    }
    assert.equal(data.readUInt16BE(0),got);
    // 实机先报告行号 149，传图过程中另有一条独立四零通知。其余异常为模拟注入。
    if(rowTest&&got>=150&&!writer.injected){
      writer.injected=true;
      rx(Buffer.from('5555d30300950144aaaa','hex'));
      const report=send(0xd3,[0,150]);
      if(test==='row split zeros'){
        const status=send(0xb3,[0,0,0,0,12,27,0,0,0,0,0]);
        rx(status.subarray(0,4));rx(status.subarray(4,8));rx(status.subarray(8));rx(report);
      }else if(replay)rx(Buffer.alloc(4));
      else{
        if(test==='row corrupt'){report[6]^=1;rx(report)}
        if(test==='row error')rx(send(0xdb,[1]));
        if(test==='row garbage')rx(Buffer.concat([Buffer.from([9,8,7,6]),report]));
        if(test==='row unexpected ack')rx(Buffer.concat([Buffer.from([3]),send(0xe4,[1])]));
        if(test==='row joined zeros')rx(Buffer.concat([Buffer.alloc(4),report]));
        if(test==='row excess zeros')rx(Buffer.alloc(5));
        throw Error('GATT Server is disconnected');
      }
    }
    const solid=c===0x85,line=solid?data.subarray(6):new Uint8Array(Math.ceil(W/8)),num=solid?data[5]:data[2];
    assert.equal(line.length,Math.ceil(W/8));
    const bitstring=[...line].map(x=>x.toString(2).padStart(8,'0')).join('');
    if(solid)assert.equal(data.readUInt16LE(3),bitstring.split('1').length-1);
    assert(!bitstring.slice(W).includes("1"));pixels.push(bitstring.slice(0,W).repeat(num));got+=num;return;
   }else if(c===0xe3){assert.equal(got,H);finished=true;
     if(replay){rx(Buffer.from('5555d303016101b1aaaa','hex'));reply=send(0xe4,[1])}
     else reply=Buffer.concat([send(0xd3,[(H-1)>>8,(H-1)&255]),send(0xe4,[1])]);
   }else if(c===0xf3){assert(finished);assert.equal(pages,copies);reply=send(0xf4,[1])}
   else throw Error('unexpected '+c);
   if(test==='hidden before'&&c===35)env.document.hidden=true;
   if(test==='unknown start'&&c===1)reply=send(2,[0xff]);
   if(test==='unknown end'&&c===0xf3)reply=send(0xf4,[2]);
   if(test==='end extra byte'&&c===0xf3)reply=send(0xf4,[1,1]);
   if(test==='prefixed page ack'&&c===0xe3)reply=Buffer.concat([Buffer.from([3]),send(0xe4,[1])]);
   if(test==='zeros during commit'&&c===0xe3){rx(Buffer.alloc(4));return}
   if(test==='double end'&&c===0xf3){rx(Buffer.alloc(4));return}
   if(test==='wrong page ack'&&c===0xe3)reply=send(0xe4,[2]);
   if(test==='short rows'&&c===0xe3)reply=Buffer.concat([send(0xd3,[0,61]),send(0xe4,[1])]);
   if(test==='no rows report'&&c===0xe3)reply=send(0xe4,[1]);
   if(session==='two jobs'&&inspections===3&&c===0xe3)reply=send(0xe4,[1]);
   if(test==='zero progress'&&c===0xa3&&finished){pages=1;reply=send(0xb3,[0,1,0,0])}
   if(test==='fragmented'){for(const item of reply)rx(Buffer.from([item]))}else rx(reply);
 }};
 const gatt={connected:false,async connect(){
   opens++;this.connected=true;return this;
 },disconnect(){this.connected=false},
 async getPrimaryService(id){assert.equal(id,svc);return {async getCharacteristic(key){assert.equal(key,characteristic);return writer}}}};
 const bluetooth={async requestDevice(o){
    requests++;assert.equal(o.filters[0].namePrefix,'B1');assert.equal(o.optionalServices[0],svc);
    return {...event,gatt,id:'test',name:'B1-ABC'};
 }};
 const env={window:{isSecureContext:true,location:{protocol:'content:'},addEventListener(k,f){pageEvents[k]=f}},navigator:{userAgent:'Android',bluetooth},
 document:{getElementById:get,createElement:make,querySelector:()=>make('tape')},setTimeout(f,n){
   if(n===60000){const timer={fire:f};idleTimers.add(timer);return timer}
   return setTimeout(f,n>2000?120:0);
 },clearTimeout(timer){if(!idleTimers.delete(timer))clearTimeout(timer)}};
 const idleTimers=new Set();
 function expire(){
   assert.equal(idleTimers.size,1);
   clock+=60000;
   [...idleTimers][0].fire();
   assert.equal(idleTimers.size,0);assert(!gatt.connected);
   assert.equal(el.linkState.textContent,'已选定 · 待连接');
 }
 let held=false,locks=0;
 if(session&&session!=='no locks'){
   env.navigator.locks={async request(key,options,run){
     locks++;
     assert.equal(key,'niimbot-b1pro:test');assert(options.ifAvailable);
     if(session==='busy'||held)return run(null);
     if(session==='blocked')throw Object.assign(Error('blocked'),{name:'SecurityError'});
     held=true;
     try{return await run({})}finally{held=false}
   }};
 }
 env.Date=class extends Date{static now(){return clock}};
 vm.runInNewContext(scripts,env);assert.equal(requests,0);assert.equal(el.preview.width,440);
 require('./sample.cjs')(env,true);
 el.b1Switch.onclick();assert.equal(el.preview.width,W);assert.equal(el.preview.height,H);assert.equal(requests,0);
 if(test==='chooser'){
  el.inspect.onclick();assert.equal(requests,0);await el.chooseTest.onclick();assert.equal(requests,1);assert.equal(opens,0);assert.equal(hist.length,0);return;
 }
 if(test==='card'||test==='tall'){
  for(const [i,l] of layouts.entries()){
   l.onclick();assert(!el.print.disabled,el.warning.textContent);
   fs.writeFileSync('test-results/b1/'+size+'-'+i+'.png',el.preview.toBuffer('image/png'));
   const v=el.process.value;el.process.value='氮气浸渍厌氧日晒后水洗干燥';el.fields.oninput();
   assert(!el.print.disabled,el.warning.textContent);el.process.value=v;el.fields.oninput();
  }
  layouts[0].onclick();
 }
 if(test==='roll match'){el.stock.value='50x70';el.stock.onchange();el.copies.value='8'}
 await el.connect.onclick();assert.equal(requests,1);
 if(session==='busy'||session==='notify timeout'){
   assert.equal(el.message.dataset.state,'error');assert(!held);assert(!gatt.connected);
   assert.equal(opens,session==='busy'?0:1);assert.equal(hist.length,0);
   assert.match(el.message.textContent,session==='busy'?/未排队/:/开启精臣通知超时/);return;
 }
 assert.equal(opens,1);assert(hist.every(c=>[193,165,64,220,26].includes(c)));
 assert(!el.log.textContent.includes('01 02 03 04 05 06 07 08'));
 if(['bad protocol','B1','bad crc','timeout','open','paper','new firmware','roll checksum','roll partial'].includes(test)){
   assert(!gatt.connected);assert.equal(el.message.dataset.state,'error',test);assert.equal(el.linkState.textContent,'未连接');return;
 }
 assert.equal(el.message.dataset.state,'ok',el.log.textContent);
 assert.equal(gatt.connected,test!=='roll no reply');
 assert.equal(el.linkState.textContent,gatt.connected?'已连接':'已选定 · 待连接');
 assert.equal(el.batteryLabel.textContent,gatt.connected?'电量':'上次电量');
 assert.equal(el.batteryText.textContent,'100%');
 if(test==='battery'){
   // 无 RFID 时也能取得电量，刷新不增加握手或另发 40/0A。
   assert.deepEqual(hist,[0xc1,0xa5,0x40,0xdc]);
   for(const percent of [0,1,3,4,20,21,65,100,101,255]){
     battery=percent;
     const before=hist.length;
     await el.rollRefresh.onclick();
     assert.deepEqual(hist.slice(before),[0xdc]);
     assert.equal(el.batteryLabel.textContent,'电量');
     assert.equal(el.batteryText.textContent,percent>100?'未知':percent+'%');
     assert.equal(el.batteryInfo.dataset.level,percent>100?'unknown':percent<=20?'low':'normal');
     assert.equal(+el.batteryFill.width,percent>100?0:16*percent/100);
   }
   assert.equal(opens,1);assert.equal(notifications,1);
   battery=37;
 }
 if(session){
   assert.equal(held,!['no locks','blocked'].includes(session));
   assert.deepEqual(hist,[0xc1,0xa5,0x40,0xdc,0x1a]);
   assert.equal(idleTimers.size,1);
   if(['cancel','leave','switch'].includes(session)){
     if(session==='cancel')await el.connect.onclick();
     if(session==='leave')pageEvents.pagehide();
     if(session==='switch')el.lpSwitch.onclick();
     await new Promise(resolve=>setImmediate(resolve));
     assert(!held);assert(!gatt.connected);assert.equal(idleTimers.size,0);
     assert(el.rollBox.hidden);assert.equal(vm.runInContext('currentBattery',env),null);
     assert.equal(el.linkState.textContent,'未连接');assert.deepEqual(Object.keys(handlers),[]);return;
   }
   if(session==='fast'){
     const stale=[...idleTimers][0].fire;
     clock+=1000;await el.rollRefresh.onclick();stale();
     assert(held);assert(gatt.connected);assert.equal(idleTimers.size,1);
     assert.deepEqual(hist.slice(5),[0xdc,0x1a]);
   }
 }
 if(test==='roll match'){
   assert.equal(el.stock.value,'40x30');assert.equal(el.copies.value,'1');assert.equal(el.preview.width,472);
   assert.equal(vm.runInContext('preferredStock',env),'50x70');
   assert.equal(el.rollTitle.textContent,'40 × 30 mm');assert.equal(el.rollRemaining.textContent,'229 张');
   assert.equal(el.rollCode.hidden,false);assert.equal(el.rollRemember.hidden,true);
 }
 if(test==='roll refresh'){
   await el.rollRefresh.onclick();assert.equal(opens,1);assert(gatt.connected);assert.equal(notifications,1);
   assert.equal(el.rollRemaining.textContent,'221 张');assert(!hist.includes(0x21));return;
 }
 if(test==='roll mismatch'||test==='roll unsupported'){
   if(test==='roll mismatch'){el.stock.value='50x30';el.stock.onchange()}
   await el.print.onclick();assert(!el.confirmPrint.open);assert(!el.rollWarning.hidden);assert.equal(opens,1);
   if(test==='roll mismatch'){el.rollMatch.onclick();assert.equal(el.stock.value,'40x30')}
   return;
 }
 if(test==='roll unknown'){
   const store=new Map();env.location={protocol:'file:',pathname:'/bean.html'};
   env.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
   env.askCard=async()=>true;
   assert(!el.rollRemember.hidden);assert.match(el.rollTitle.textContent,/未匹配/);
   el.stock.value='37x33';el.stock.onchange();await el.rollRemember.onclick();
   assert.deepEqual([...store.values()],['37x33']);
   el.stock.value='50x30';el.stock.onchange();await el.rollRefresh.onclick();
   assert.equal(el.stock.value,'37x33');await el.rollRemember.onclick();assert.equal(store.size,0);return;
 }
 if(['roll capacity absent','roll short','roll no reply','roll invalid'].includes(test))assert.equal(el.rollRemaining.textContent,'未知');
 if(test==='switch'){el.lpSwitch.onclick();assert(!gatt.connected);assert.equal(el.preview.width,440);assert.equal(el.linkState.textContent,'未连接');return}
 if(batch||copies>1){el.copies.value=String(copies);el.copies.oninput();assert.equal(el.printText.textContent,'打印 '+copies+' 张')}
 if(test==='size ack'){
   vm.runInContext('pendingLocal.set(profile,{model:profile,id:"old",copies:1,paper:"40 × 30 mm",detail:"old"});sync()',env);
   assert.equal(el.printText.textContent,'打印 1 张');
 }
 await el.print.onclick();assert(el.confirmPrint.open,[el.message.textContent,el.warning.textContent,el.log.textContent].join("\n"));assert.equal(el.proof.height,H);assert.equal(opens,1);
 assert.equal(el.previousResult.hidden,test!=='size ack');
 if(test==='roll low'){
   assert.equal(el.rollRemaining.textContent,'0 张');assert.equal(el.rollRemaining.dataset.low,'true');
   assert.match(el.confirmRoll.textContent,/剩余 0 张/);assert.match(el.confirmRoll.textContent,/不足/);el.cancel.onclick();return;
 }
 if(batch){
   assert.equal(el.sendText.textContent,'确认打印 '+copies+' 张');
   assert.match(el.paperHint.textContent,/一次提交/);assert(el.copies.disabled);el.copies.value='4';
 }
 if(test==='cancel'){el.cancel.onclick();await el.send.onclick();assert.equal(opens,1);return}
 const reconnect=['expire','overdue','lost','hidden','late','silent loss'].includes(session);
 if(test==='swap'||session==='expire')expire();
 if(session==='overdue')clock+=61000; // 后台计时器尚未回调
 if(session==='late')rx(send(0x1b,[0]));
 if(session==='lost'||session==='silent loss'){
   gatt.connected=false;if(session==='lost')handlers.gattserverdisconnected();
 }
 if(session==='hidden'){
   env.document.hidden=true;pageEvents.visibilitychange();env.document.hidden=false;
 }
 if(['lost','hidden','late','expire'].includes(session)){
   await new Promise(resolve=>setImmediate(resolve));
   assert(!held);assert(!gatt.connected);assert.equal(idleTimers.size,0);
   assert.equal(el.linkState.textContent,'已选定 · 待连接');
   assert.deepEqual(Object.keys(handlers),[]);assert(el.confirmPrint.open);
 }
 const result=el.send.onclick();assert(el.lpSwitch.disabled);await el.send.onclick();await result;
 assert.equal(opens,reconnect||['swap','roll no reply'].includes(test)?2:1);
 assert.equal(notifications,opens);assert(hist.filter(c=>c===1).length<=1);
 assert.equal(gatt.connected,el.message.dataset.state==='ok'&&test!=='roll no reply'&&session!=='background print',test);
 if(!gatt.connected){assert.equal(idleTimers.size,0);assert.deepEqual(Object.keys(handlers),[])}
 assert.equal(el.copies.value,'1');assert(!el.copies.disabled);
 const previous=vm.runInContext('unresolved(profile)',env);
 if(test==='battery'){
   assert.equal(el.batteryLabel.textContent,'电量');assert.equal(el.batteryText.textContent,'37%');
   assert.equal(hist.filter(c=>c===0x40).length,1);
   expire();assert.equal(el.batteryLabel.textContent,'上次电量');assert.equal(el.batteryText.textContent,'37%');
 }
 assert.equal(el.printText.textContent,'打印 1 张');
 if(session){
   assert.equal(requests,1);
   assert.equal(locks,session==='no locks'?0:opens);
   if(session==='status timeout'){
     assert(!held);assert(!gatt.connected);assert(!previous);
     assert.match(el.message.textContent,/0xDC.*超时/);assert.deepEqual(hist.slice(5),[0xdc]);return;
   }
   assert.equal(el.message.dataset.state,'ok',el.log.textContent);
   if(reconnect)assert.deepEqual(hist.slice(5,10),[0xc1,0xa5,0x40,0xdc,0x1a]);
   else assert.deepEqual(hist.slice(5,7),[0xdc,0x1a]);
   assert.equal(held,!['no locks','blocked','background print'].includes(session));
   assert.equal(hist.filter(c=>c===0xe3).length,1);assert.equal(pages,copies);
   if(session==='two jobs'){
     assert.match(el.log.textContent,/最高行号 353/);
     got=0;finished=false;pages=0;pixels.length=0;
     await el.print.onclick();await el.send.onclick();
     assert.equal(el.message.dataset.state,'ok',el.log.textContent);
     assert.match(el.log.textContent,/最高行号 未提供/);
     assert.equal(opens,1);assert.equal(notifications,1);assert.equal(locks,1);
     assert.equal(inspections,3);
     for(const cmd of [1,0xe3,0xf3])assert.equal(hist.filter(c=>c===cmd).length,2);
   }
   if(gatt.connected)expire();
   await new Promise(resolve=>setImmediate(resolve));assert(!held);assert.deepEqual(Object.keys(handlers),[]);
   return;
 }
 if(test==='size ack')assert(!previous);
 if(double){
   assert.equal(hist.filter(c=>c===0xe3).length,1);
   if(['double during','double between','double resolved','double split'].includes(test)){
     assert.equal(poll,5);assert(!previous);assert.match(el.message.textContent,/已确认 2 张/);
     assert.equal(el.log.textContent.includes('页数轮询 · 独立通知'),test!=='double split');
   }else{
     assert(previous);assert.equal(el.message.dataset.state,'error');
     assert.equal(hist.includes(0xf3),test==='double end');
     assert.match(el.message.textContent,test==='double timeout'?/0xA3.*超时/:/回包帧头异常/);
     if(test==='double unknown')assert.match(el.log.textContent,/页数轮询.*等待 0xB3.*异常帧头 00 00 00 09/);
     return;
   }
 }
 if(test.startsWith('poll ')){
   assert.equal(hist.filter(c=>c===0xe3).length,1);
   if(test==='poll flag')assert.equal(hist.filter(c=>c===0xa3).length,3);
   else{
     assert(previous);assert.equal(el.message.dataset.state,'error');assert(!hist.includes(0xf3));
     assert.match(el.message.textContent,test==='poll timeout'?/未确认打印页数/:/扩展状态未识别/);return;
   }
 }
 if(rowTest){
   assert.match(el.log.textContent,/行号 149/);
   if(test==='row split zeros'||replay){
     assert.match(el.log.textContent,replay?/行号 353/:/行号 150/);
     assert.equal(el.log.textContent.includes('独立通知'),replay);
     if(replay){
       assert.equal(reports.length,0);assert(!previous);
       assert.deepEqual(hist.slice(hist.indexOf(0xe3)),[0xe3,...Array(9).fill(0xa3),0xf3]);
     }
   }
   else{
     assert(previous);assert.equal(el.message.dataset.state,'error');
     assert.match(el.message.textContent,test==='row corrupt'?/回包校验失败/:test==='row error'?/打印机报错 0xDB/:/回包帧头异常/);
     assert.doesNotMatch(el.message.textContent,/GATT Server/);
     if(test==='row garbage')assert.match(el.log.textContent,/异常帧头 09 08 07 06/);
     assert(!hist.includes(0xe3));assert(!hist.includes(0xf3));return;
   }
 }
 if(test==='prefixed page ack'||test==='zeros during commit'){
   assert.match(el.message.textContent,/回包帧头异常/);assert(!hist.includes(0xf3));return;
 }
 if(['size ack negative','size ack flag','size ack long','size ack corrupt'].includes(test)){
   assert.equal(el.message.dataset.state,'error');assert(!previous);
   assert.match(el.message.textContent,/图像尚未发送/);
   assert(!hist.some(c=>[0x84,0x85,0xe3].includes(c)));return;
 }
 if(['roll swap','roll lost','roll timeout after','roll became low'].includes(test)){
   assert.equal(el.message.dataset.state,'error');assert(!previous);assert.match(el.message.textContent,/未启动/);
   assert(!hist.some(c=>[0x21,0x23,1,0x13,0x84,0x85,0xe3].includes(c)));return;
 }
 if(test==='roll match'||test==='roll split')assert.equal(el.rollRemaining.textContent,'228 张');
 if(test==='batch roll')assert.equal(el.rollRemaining.textContent,'226 张');
 if(test==='no 14'||test.startsWith('B3 ')&&!delayed){
   assert.equal(el.message.dataset.state,'error');assert(!previous);
   assert.equal(got,0);assert(!hist.includes(0xe3));
   if(test==='no 14')assert.match(el.message.textContent,/0x13.*超时/);
   return;
 }
 if(test==='hidden before'){
   assert(!hist.includes(1));assert(!previous);assert.match(el.message.textContent,/后台/);return;
 }
 if(['unknown start','unknown end','end extra byte','wrong page ack','short rows','zero progress'].includes(test)){
   assert.equal(el.message.dataset.state,'error');
   if(test==='unknown start'){assert(!hist.includes(0x13));assert(!previous);assert.match(el.message.textContent,/图像尚未发送/)}
   else{assert(previous);assert.match(el.message.textContent,/未知/)}
   if(test==='short rows')assert.match(el.log.textContent,/最高行号 61/);
   if(test==='zero progress')assert.equal(hist.filter(c=>c===0xa3).length,4);
   return;
 }
 if(test==='no rows report')assert.match(el.log.textContent,/最高行号 未提供/);
 if(batch){
   assert.equal(hist.filter(c=>c===0xe3).length,1);assert.equal(hist.filter(c=>c===0x13).length,1);
   if(['batch drop','batch excess','batch back','batch stall'].includes(test)){
     assert.equal(el.message.dataset.state,'error');assert(!hist.includes(0xf3));
     assert.match(el.message.textContent,/仍可能继续打印/);
     if(test!=='batch excess')assert.match(el.message.textContent,/已确认 1 \/ 3 张/);
     if(test==='batch stall')assert.match(el.message.textContent,/未确认打印页数/);
     if(['batch excess','batch back'].includes(test))assert.match(el.message.textContent,/页计数异常/);
     return;
   }
   assert.equal(pages,copies);assert.equal(hist.filter(c=>c===0xf3).length,1);
   assert.equal(hist.filter(c=>c===0xa3).length,copies+1);
   assert(el.message.textContent.includes("已确认 "+copies+" 张"),el.message.textContent);
 }
 if(test==='swap'||test==='printer error'||test==='disconnect'||test==='refused'){
   assert.equal(!!previous,test==='disconnect');
   assert.equal(el.message.dataset.state,'error');assert(!hist.includes(0xe3));if(test==='swap')assert(!hist.includes(0x21));return
 }
 assert.equal(el.message.dataset.state,'ok',el.log.textContent);
 assert.equal(hist.at(-1),0xf3);assert.equal(hist.filter(c=>c===1).length,1);
 const d=el.proof.getContext('2d').getImageData(0,0,W,H).data;
 const recovered=pixels.join('');assert.equal(recovered.length,d.length/4);
 for(let i=0;i<recovered.length;i++)assert.equal(+recovered[i],d[i*4]===0?1:0);
}
(async()=>{for(const t of [
 ...['fast','two jobs','expire','overdue','lost','silent loss','late','hidden','cancel','switch','leave',
    'busy','no locks','blocked','notify timeout','status timeout','background print'].map(t=>'session '+t),
 'battery','size ack','size ack split','size ack coalesced','size ack negative','size ack flag','size ack long','size ack corrupt',
 'double during','double between','double resolved','double split','double unknown','double joined','double timeout','double end',
 'row split zeros','row zeros','row corrupt','row error','row garbage','row unexpected ack','row joined zeros','row excess zeros','prefixed page ack','zeros during commit',
 'poll flag','poll unknown','poll error','poll timeout','B3 early flag',
 'roll match','roll unknown','roll swap','roll refresh','roll mismatch','roll low','roll became low','roll lost','roll split','roll short','roll no reply','roll timeout after','roll invalid','roll checksum','roll partial','roll unsupported','roll capacity absent','batch roll',
 'B3 before 14','40x30','split B3','no 14','batch B3','B3 invalid progress','B3 unknown length','B3 error','B3 bad checksum','custom','maximum',
 'chooser','B1','bad protocol','bad crc','timeout','open','paper','new firmware','switch','cancel','swap','refused','printer error','disconnect','card','tall','fragmented','batch','batch tall','batch 99','batch slow','batch stall','batch drop','batch excess','batch back',
 'hidden before','unknown start','unknown end','end extra byte','wrong page ack','short rows','no rows report','zero progress']){
 await run(t);console.log('PASS',t)
}})().catch(e=>{console.error(e);process.exitCode=1})
