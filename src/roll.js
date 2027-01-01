// 商品码标识耗材规格。不要根据张数推断纸型，也不保存单卷 UID 或序列号。
const knownRolls=new Map([["6971501227750","40x30"]]);
let currentRoll=null,currentBattery=null;
class RollChanged extends Error {}

function rollKey(code){return "beanpress:roll:"+beanScope()+":"+code}
function rollStock(roll){
  if(!roll?.code||roll.type!==1)return null;
  if(knownRolls.has(roll.code))return knownRolls.get(roll.code);
  try{
    const value=localStorage.getItem(rollKey(roll.code));
    if(stockSize(value))return value;
  }catch{}
  return null;
}
function rollCount(roll){
  return roll?.remaining==null?"余量未知":"预计剩余 "+roll.remaining+" 张";
}
function rollMismatch(roll,stock){
  if(roll&&roll.type!==1)return "无法确认是间隙纸，请更换纸卷后刷新。";
  const mapped=rollStock(roll);
  if(mapped&&mapped!==stock)return "纸卷为 "+stockSize(mapped).name+"，与当前设计不符。请匹配尺寸后重新预览。";
  return "";
}
function lowPaper(roll,copies){return roll?.remaining!=null&&copies>roll.remaining}
const lowPaperText="纸卷余量可能不足，请核对实际剩余张数。";
function syncRoll(){
  const visible=isB1()&&!!selected;
  $("rollBox").hidden=!visible;
  if(!visible)return;
  const battery=currentBattery,last=!hasB1Connection(selected);
  $("batteryLabel").textContent=last&&battery!=null?"上次电量":"电量";
  $("batteryText").textContent=battery==null?"未知":battery+"%";
  $("batteryInfo").dataset.level=battery==null?"unknown":battery<=20?"low":"normal";
  $("batteryFill").setAttribute("width",16*(battery??0)/100);
  const r=currentRoll,stock=$("stock").value,mapped=rollStock(r);
  const known=knownRolls.has(r?.code),mismatch=mapped&&mapped!==stock;
  $("rollTitle").textContent=mapped?stockSize(mapped).name:r?.code?"未匹配":"手动纸型";
  $("rollRemaining").textContent=r?.remaining==null?"未知":r.remaining+" 张";
  const low=lowPaper(r,readCopies());
  $("rollRemaining").dataset.low=String(low);
  $("rollCode").hidden=!r?.code;
  $("rollCode").textContent=r?.code?"商品码 "+r.code:"";
  const info=[];
  if(mapped)info.push(known?"自动识别":"本机记忆");
  else info.push(r?.code?"请选好纸型后记住尺寸":"未读到商品码，请手动核对尺寸");
  if(r?.capacity!=null)info.push("每卷 "+r.capacity+" 张");
  $("rollInfo").textContent=info.join(" · ");
  const warning=rollMismatch(r,stock)||(low?lowPaperText:"");
  $("rollWarning").hidden=!warning;
  $("rollWarning").textContent=warning;
  $("rollMatch").hidden=!mismatch;
  $("rollMatch").textContent=mapped?"匹配 "+stockSize(mapped).name:"";
  $("rollRemember").hidden=!r?.code||r.type!==1||known;
  $("rollRemember").textContent=mapped?"忘记此尺寸":"记住 "+stockSize(stock).name;
  for(const id of ["rollMatch","rollRemember","rollRefresh"])$(id).disabled=locked||!!pendingJob;
}
function matchRoll(){
  const mapped=rollStock(currentRoll);
  if(!mapped||mapped===$("stock").value)return false;
  setStock(mapped);
  changePaper(); // 自动匹配只改变当前纸型，不覆盖手选的常用纸卷。
  return true;
}
function setConnectedRoll(roll){
  currentRoll=roll;
  const changed=matchRoll();
  const name=rollStock(roll);
  const hint=changed?"已匹配 "+paperSize().name+"，份数已恢复为 1 张。请核对预览。":
    name?"纸卷尺寸已匹配。打印前会复查纸卷。":"请按纸卷标注手动核对尺寸。";
  message(hint,"ok");
}
async function refreshRoll(){
  if(!isB1()||!selected||locked||pendingJob)return;
  const d=selected;
  locked=true;sync();
  message("正在读取纸卷和电量…");
  try{
    const roll=await usePrinter(d,p=>p.inspectRoll());
    if(selected===d)setConnectedRoll(roll);
  }catch(e){failure(e)}
  finally{locked=false;sync()}
}
async function rememberRoll(){
  const r=currentRoll,stock=$("stock").value;
  if(!r?.code||r.type!==1||knownRolls.has(r.code)||locked||pendingJob)return;
  const mapped=rollStock(r),name=stockSize(mapped||stock).name;
  const action=mapped?"忘记尺寸":"记住尺寸";
  const text="商品码 "+r.code+" · "+name+"。"+(mapped?"仅删除本机的尺寸记忆，当前设计保持不变。":
    "请核对纸卷包装。下次读到同一商品码时，将自动使用这个尺寸。");
  if(!await askCard(action+"？",text,action,!!mapped))return;
  if(locked||pendingJob||currentRoll!==r||stock!==$("stock").value||rollStock(r)!==mapped)return;
  try{
    if(mapped)localStorage.removeItem(rollKey(r.code));
    else localStorage.setItem(rollKey(r.code),stock);
    message(mapped?"已忘记此商品码的尺寸。":"已在本机记住 "+name+"。","ok");
  }catch{message("无法保存纸卷设置，请检查浏览器的本机存储权限。","error")}
  syncRoll();
}
// 确认页已冻结点阵，只能校验，不能在这里重排并直接开印。
function checkJobRoll(job,fresh){
  currentRoll=fresh;
  const before=job.roll;
  if((before?.code||"")!==(fresh?.code||"")||before?.type!==fresh?.type)
    throw new RollChanged("纸卷信息已变化，请点「刷新状态」后重新确认。");
  const mismatch=rollMismatch(fresh,job.stock);
  if(mismatch)throw new RollChanged(mismatch);
  if(lowPaper(fresh,job.copies)&&!lowPaper(before,job.copies))throw new RollChanged(lowPaperText);
}
