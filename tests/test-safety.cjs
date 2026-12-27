// Simulated only: never calls Web Bluetooth. Repeat the late GATT resolution sequence.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const env=vm.createContext({setTimeout:(f,ms)=>setTimeout(f,ms===12000?8:1000),clearTimeout});
for(const file of ["protocol","b1"])vm.runInContext(fs.readFileSync("src/"+file+".js","utf8"),env);
async function late(driver,retry){
  const Driver=vm.runInContext(driver,env);
  let count=0,disconnects=0,release,stop;
  const listeners=new Set();
  const gatt={connected:false,connect(){
    if(!count++)return new Promise(r=>release=r);
    this.connected=true;return Promise.resolve(this)
  },disconnect(){this.connected=false;disconnects++;for(const fn of [...listeners])fn()},
  getPrimaryService(){return new Promise((r,f)=>stop=f)}};
  const d={name:driver==="Printer"?"LP0034B-unit":"B1-unit",gatt,
    addEventListener(k,f){listeners.add(f)},removeEventListener(k,f){listeners.delete(f)}};
  const first=new Driver(d,()=>{},()=>{});
  await assert.rejects(first.open(),/连接.*超时/);
  first.close();
  const tick=()=>new Promise(r=>setImmediate(r));
  if(!retry){
    gatt.connected=true;release(gatt);await tick();assert.equal(disconnects,1);assert(!gatt.connected);
  }else{
    const second=new Driver(d,()=>{},()=>{});
    const job=second.open().catch(e=>e.message);
    await tick();assert(gatt.connected&&!second.dead);
    release(gatt);await tick();
    assert(gatt.connected&&!second.dead);assert.equal(disconnects,0);
    stop(Error("end test"));await job;second.close();assert.equal(disconnects,1)
  }
  assert.equal(listeners.size,0);
  console.log("PASS",driver,retry?"late resolution during retry":"cleanup orphaned connection")
}
// 缓冲区腾空后能继续传图，开始前和结束后还要等打印机空闲。
async function checkStages(){
  const Printer=vm.runInContext("Printer",env);
  const driver=new Printer(null,()=>{},()=>{});
  for(const [stage,buffer,expected] of [
    ["check",false,[100]],["buffer",false,[]],["buffer",true,[100]],["finish",false,[500,500]]
  ]){
    const delays=[];
    env.setTimeout=(fn,ms)=>{delays.push(ms);fn()};
    let calls=0;
    driver.status=async()=>({busy:++calls===1,buffer:buffer&&calls===1,printing:false});
    await driver.waitFor(stage);
    assert.deepEqual(delays,expected,stage);
    assert.equal(calls,stage==="buffer"&&!buffer?1:2);
  }
  driver.status=async()=>({printing:true});
  await assert.rejects(driver.waitFor("check"),/已有打印任务/);
  console.log("PASS separate buffer and idle checks");
}
(async()=>{
  for(const d of ["Printer","B1Printer"])for(const retry of [false,true])await late(d,retry);
  await checkStages();
})().catch(e=>{console.error(e);process.exitCode=1})
