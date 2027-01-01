// 只存待核对的进度。字段、设备名、点阵与通信内容不进入这份记录。
const APP_VERSION="__APP_VERSION__";
let runningJob=null,sessionNo=0;
const pendingLocal=new Map();
const summary=[];
function logText(text){
  const name=link?.device?.name?.trim()||selected?.name?.trim();
  return (name?text.split(name).join("[设备]"):text).replace(/LP0034B[0-9a-z_-]+|B1(?:_?PRO)?[-_][0-9a-z_-]+/gi,"[设备]");
}
function trace(text){
  summary.push(new Date().toTimeString().slice(0,8)+"  "+logText(text));
}
function resetSummary(label){
  summary.length=0;
  trace("豆签 v"+APP_VERSION+" · "+printerName()+" · "+label);
}
function pendingKey(model){return "beanpress:unresolved:"+model+":"+beanScope()}
function unresolved(model){
  const local=pendingLocal.get(model);
  try{
    const v=JSON.parse(localStorage.getItem(pendingKey(model))||"null");
    if(v&&v.model===model&&typeof v.id==="string"&&typeof v.detail==="string")return v.id===local?.id?local:v;
  }catch{}
  return local;
}
function showPreviousResult(){
  const item=unresolved(profile);
  $("previousResult").hidden=!item;
  $("previousResult").textContent=item?
    "上次任务（"+item.paper+"，"+item.copies+" 张）结果未确认。请留意已出纸张数，避免重复打印。":"";
}
function recordPending(job,detail){
  const item={id:job.id,model:job.profile,paper:job.paper.name,copies:job.copies,time:job.time,detail};
  try{
    localStorage.setItem(pendingKey(job.profile),JSON.stringify(item));
    pendingLocal.delete(job.profile);
  }catch{
    pendingLocal.set(job.profile,item);
    if(!job.memoryOnly){job.memoryOnly=true;trace("本机存储不可用，待核对状态仅在当前页面保留")}
  }
}
function removePending(item){
  if(unresolved(item.model)?.id!==item.id)return true;
  pendingLocal.delete(item.model);
  try{localStorage.removeItem(pendingKey(item.model))}catch{}
  return !unresolved(item.model);
}
function clearCheckpoint(job){
  if(job.recorded)removePending({id:job.id,model:job.profile});
  job.recorded=false;
}
function outcome(job){
  const n=job.copies,done=job.completed||0;
  if(job.profile==="b1pro"){
    if(!job.started)return "未启动 "+n+" 张。";
    if(!job.imageAttempted)return "图像尚未发送（0 / "+job.rows.length+" 包）。请等打印机空闲后再试。";
    const end=done===n?"精臣报告 "+n+" 张，整批结果未知。":"精臣已确认 "+done+" / "+n+" 张。其余 "+(n-done)+" 张结果未知。";
    return end+"机器仍可能继续打印，请核对出纸，勿重复提交。";
  }
  if(!job.started)return "已确认 "+done+" 张，未启动 "+(n-done)+" 张。";
  return "已确认 "+done+" 张，第 "+(done+1)+" 张结果未知，未启动 "+(n-done-1)+" 张。";
}
function checkpoint(job,stage){
  job.phase=stage;
  trace((job.profile==="supvan"?"第 "+(job.completed+1)+" 张 · ":"")+stage);
  job.recorded=true;
  recordPending(job,outcome(job)+"\n"+stage);
}
function guardStart(job){
  if(document.hidden||job.backgrounded)throw Error("页面已切到后台，未启动新的打印");
  if(job.stopAfter)throw Error("已按要求停止，未启动新的一张");
}
function startSheet(job){
  guardStart(job);
  job.started=true;
  if(job.profile==="b1pro")trace("尝试启动整批 0x01");
  else checkpoint(job,"尝试启动 0x13");
}
function beginCommit(job){
  job.commitSent=true;
  job.commitName=job.profile==="supvan"?"第 "+job.block+"/"+job.blocks.length+" 块 0x10":"整批 0xE3";
  checkpoint(job,job.commitName+" 尝试提交，写入未确认");
}
function commitWritten(job){
  checkpoint(job,job.commitName+" 写入完成，等待设备应答");
}
function syncRunBar(text){
  const job=runningJob;
  $("runBar").hidden=!job;
  if(!job)return;
  $("runProgress").textContent=text;
  $("quickStop").hidden=$("stopBatch").hidden||job.profile!=="supvan"||job.copies<2;
  $("quickStop").disabled=!!job.stopAfter;
  $("quickStop").textContent=job.stopAfter?"即将停止":"本张后停止";
}
function initSafety(){
  $("quickStop").onclick=()=>$("stopBatch").click();
  window.addEventListener("storage",e=>{
    if(pendingJob&&(!e.key||e.key===pendingKey(profile)))showPreviousResult();
  });
  window.addEventListener("visibilitychange",()=>{
    if(!document.hidden)return;
    releaseIdleB1("页面转入后台");
    if(!runningJob)return;
    const job=runningJob;
    job.backgrounded=true;
    trace("页面转入后台 · "+(job.started?"已启动":"未启动下一张"));
    if(job.profile==="supvan"&&job.started)job.stopAfter=true;
  },true);
  window.addEventListener("pageshow",()=>{if(!runningJob)sync()});
  $("jumpLog").onclick=()=>{
    showLog(true);$("diagnosis").scrollIntoView({block:"center"});$("log").focus({preventScroll:true});
  };
}
