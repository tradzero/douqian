// 仅显示打开方式，不显示路径。自检的设备选择器与实际打印会话分离。
const diagnostics=$("diagnostics");
function environment(){
  const scheme=window.location?.protocol||"";
  const policy=document.permissionsPolicy||document.featurePolicy;
  let allowed=null;
  try{if(policy?.features?.().includes("bluetooth"))allowed=policy.allowsFeature("bluetooth")}catch{}
  const names={"content:":"安卓共享文件 · content://","file:":"本地文件 · file://","https:":"HTTPS 网页","http:":"HTTP 网页"};
  const platform=inWechat?"微信内置浏览器":/Android/i.test(navigator.userAgent)?"安卓浏览器":"浏览器";
  const api=typeof navigator.bluetooth?.requestDevice==="function";
  const items=[["打开方式",names[scheme]||scheme||"未知"],["运行环境",platform],["安全上下文",window.isSecureContext?"是":"否"],["网页蓝牙接口",api?"已提供":"未提供"],["当前目标",printerName()]];
  if(allowed!==null)items.push(["页面策略",allowed?"允许":"已阻止"]);
  const el=$("env");
  items.unshift(["豆签版本","v"+APP_VERSION+" β"],["离线文件",$("offline")?.textContent||"单文件 HTML"],
    ["已选设备",selected?"尾号 "+selected.name.trim().slice(-4):"未选择"]);
  el.replaceChildren();
  for(const [k,v] of items){
    const name=document.createElement("span"),value=document.createElement("b");
    name.textContent=k;value.textContent=v;el.append(name,value);
  }
  $("testNote").textContent=!supported?unavailable:allowed===false?"网页蓝牙被当前页面策略禁止，请用 Chrome 单独打开页面。":"满足初步条件。还需确认能调出选择器、系统允许扫描、打印机可连接。";
  $("chooseTest").disabled=!supported||allowed===false;
  $("testResult").textContent="";
}
$("inspect").onclick=()=>{if(locked||pendingJob)return;environment();diagnostics.showModal()};
$("testClose").onclick=$("testBack").onclick=()=>diagnostics.close();
$("chooseTest").onclick=async()=>{
  if(!diagnostics.open||locked||pendingJob||!supported||$("chooseTest").disabled)return;
  const result=$("testResult");
  $("chooseTest").disabled=true;
  result.textContent="等待设备选择器…";
  try{
    await navigator.bluetooth.requestDevice(chooseOptions());
    result.textContent="已选择设备。没有连接或写入，也未更改豆签当前选择。";
  }catch(e){
    result.textContent=e.name==="NotFoundError"?"没有选择设备。如果刚才看见了列表，选择器已可用，尚未验证连接。":
      e.name==="SecurityError"||e.name==="NotAllowedError"?"当前打开方式或权限拒绝蓝牙请求。检查 Chrome 的附近设备权限，或改用 HTTPS / 手机本机 localhost。":
      "未能完成自检 · "+e.name+" · "+e.message;
  }finally{$("chooseTest").disabled=false}
};
