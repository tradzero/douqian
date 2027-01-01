"use strict";
const $=id=>document.getElementById(id);
// 交互前保留空白界面。导出时只将表单值和版式写进模板，避免带入运行中的通信状态。
const portableTemplate=document.documentElement?.cloneNode(true);
const originalDesign=$("bootNote").dataset.design?JSON.parse($("bootNote").dataset.design):null;
const keys=["bean","estate","origin","process","roast","roasted","notes"];
const fieldKeys=[...keys,"country","variety","altitude","weight"];
const designFields=[...fieldKeys,"brandName","length"];
const tagFields=["country","estate","variety","process","brandName","notes"];
function beanScope(){
  return location.protocol==="file:"?location.pathname:new URL("./",location.href).pathname;
}
const layouts=Array.from($("layouts").querySelectorAll("button"));
const supported=window.isSecureContext&&typeof navigator.bluetooth?.requestDevice==="function";
const inWechat=/MicroMessenger/i.test(navigator.userAgent);
const unavailable=inWechat?"微信当前未提供网页蓝牙。请保存 HTML，再从文件管理器尝试用安卓 Chrome 打开。":
  !window.isSecureContext?"当前打开方式不支持安全连接，无法使用网页蓝牙。请改用 HTTPS 页面或在 Mac 的 Chrome 中打开本文件。":
  "当前浏览器未提供网页蓝牙。可尝试用安卓或 Mac 的 Chrome 打开这个 HTML。";
let profile="supvan",preferredStock=DEFAULT_STOCK;
if(!$("stock").value)setStock(DEFAULT_STOCK);
const profiles={supvan:0,b1pro:0};
$("frame").checked=true;
$("headings").checked=true;
const isB1=()=>profile==="b1pro";
const matchesDevice=d=>isB1()?b1Candidate(d):validDevice(d);
const printerName=()=>isB1()?"精臣 B1 Pro":"硕方 LP5125BT Plus";
function chooseOptions(byName=false){
  if(isB1())return {filters:[{namePrefix:"B1"}],optionalServices:[B1_SERVICE]};
  const filter={namePrefix:PREFIX};
  if(!byName)filter.services=[ADVERTISED];
  return {filters:[filter],optionalServices:[SERVICE]};
}
let layout=0, raster, issue="", selected=null, link=null, locked=false, pendingJob=null;
let activeCard=null;
let markMode="icon", logo=null, logoVersion=0, loadingLogo=false, logoError="";
const markModes=["icon","brandMode","none"];
const lines=[];
function log(text){
  text=logText(text);
  lines.push(new Date().toTimeString().slice(0,8)+"  "+text);
  if(lines.length>300)lines.shift();
  $("log").textContent=(summary.length?"任务摘要\n"+summary.join("\n")+"\n\n最近通信\n":"")+lines.join("\n");
  $("log").scrollTop=$("log").scrollHeight;
}
function showLog(show){
  $("diagnosis").hidden=!show;
  $("showLog").setAttribute("aria-expanded",String(show));
  if(show)$("log").scrollTop=$("log").scrollHeight;
}
function message(text,kind=""){
  $("message").textContent=text;$("message").dataset.state=kind;
  $("quickMessage").textContent=kind==="error"&&runningJob?outcome(runningJob)+" "+text.split("。")[0]:text;
  $("feedback").dataset.state=kind;
  $("feedback").hidden=!!runningJob||(!kind&&!locked);
  $("jumpLog").hidden=kind!=="error";
  syncRunBar(text);
}
function readCopies(){
  const value=$("copies").value;
  return /^\d+$/.test(value)&&validCopies(+value)?+value:0;
}
function changeCopies(delta){
  const n=readCopies();
  if(locked||pendingJob||!n||!validCopies(n+delta))return;
  $("copies").value=String(n+delta);
  sync();
}
$("copies").value="1";
$("copies").oninput=sync;
$("copiesMinus").onclick=()=>changeCopies(-1);
$("copiesPlus").onclick=()=>changeCopies(1);
function sync(){
  const active=matchesDevice(selected);
  const n=readCopies(),busy=locked||!!pendingJob;
  $("copies").disabled=busy;
  $("copies").setAttribute("aria-invalid",String(!n));
  $("copiesMinus").disabled=$("copies").disabled||n<=1;
  $("copiesPlus").disabled=$("copies").disabled||!n||n>=99;
  $("copyHint").textContent=n?"1–99 张 · 仅本次":"请输入 1–99 的整数";
  for(const id of ["lpSwitch","b1Switch","stock","stockEdit","inspect","stockDefault"])$(id).disabled=busy;
  for(const id of ["pasteOpen","toolsOpen","libraryOpen","newCard","reset","undoEdit"])$(id).disabled=busy||loadingLogo;
  $("lpSwitch").setAttribute("aria-pressed",String(!isB1()));
  $("b1Switch").setAttribute("aria-pressed",String(isB1()));
  $("fields").disabled=locked;
  for(const el of [$("length"),$("headings"),...layouts])el.disabled=locked;
  $("minus").disabled=locked||+$("length").value<=30;
  $("plus").disabled=locked||+$("length").value>=100;
  $("connect").disabled=locked||!supported;
  $("byName").disabled=locked||!supported||active;
  $("save").disabled=locked||!!issue;
  const saveable=canSaveDesign();
  $("savePage").disabled=$("saveCard").disabled=busy||!saveable;
  $("saveCardText").textContent=issue&&saveable?"存草稿":"保存豆卡";
  $("print").disabled=busy||!n||!!issue||!supported;
  $("send").disabled=locked||!active||!pendingJob;
  $("deviceName").textContent=active?selected.name.trim():printerName();
  $("connectText").textContent=active?"取消选择":"连接打印机";
  const connected=isB1()&&hasB1Connection(selected);
  $("linkState").className=locked?"busy":active&&(!isB1()||connected)?"on":"";
  const chosen=isB1()?(connected?"已连接":"已选定 · 待连接"):"已选定 · 未占用";
  $("linkState").textContent=locked?(active?"通信中":"连接中"):active?chosen:"未连接";
  if(!supported)$("linkState").textContent="蓝牙不可用";
  $("printText").textContent=locked?(active?"请稍候…":"正在连接…"):n?"打印 "+n+" 张":"打印";
  syncRoll();
}
function canSaveDesign(){
  const branded=markMode==="brandMode";
  return !loadingLogo&&!(branded&&logoError)&&
    !!((branded&&(logo||$("brandName").value.trim()))||[...fieldKeys,"newNote"].some(k=>$(k).value.trim()));
}
function splitVariety(s){
  return [...new Set(s.split(/[\\\/、,，；;／|]+/).map(v=>v.trim()).filter(Boolean))];
}
function formatAltitude(value){
  const height=value.normalize("NFKC").trim().replace(/^海拔\s*:?\s*/,"").replace(/(\d),(?=\d{3}(?!\d))/g,"$1");
  if(/^(?:[?？]+|未知|不详)$/.test(height))return height;
  const bound=height.match(/^(>=|<=|[<>≥≤≈约]|大于|小于|超过|不低于|不高于)?\s*(\d{1,5})\s*(?:m(?:asl)?|米)?\s*(\+|以上|以下)?$/i);
  if(bound){
    const [,prefix="",number,suffix=""]=bound;
    if(prefix&&suffix)return "";
    return prefix+number+(suffix==="+"?"+ m":" m"+suffix);
  }
  // 斜杠可能代表多个海拔，保留原意，与区间分开处理。
  const levels=height.split(/[/\\]/).map(part=>part.trim().replace(/\s*(?:m(?:asl)?|米)$/i,""));
  if(levels.length>1&&levels.every(n=>/^\d{1,5}$/.test(n)))return levels.join("/")+" m";
  const range=height.match(/^(\d{1,5})\s*[m米]?\s*[-~～–—至]\s*(\d{1,5})\s*(?:m(?:asl)?|米)?$/i);
  return range?range[1]+"–"+range[2]+" m":"";
}
function formatWeight(value){
  const m=value.normalize("NFKC").trim().match(/^(\d+(?:\.\d+)?)\s*(kg|千克|公斤|g|克)?$/i);
  if(!m||Number(m[1])<=0)return "";
  return m[1]+(/^(kg|千克|公斤)$/i.test(m[2])?"kg":"g");
}
function dateText(item){
  if(!item.roasted)return "";
  const on=item.dateStyle==="on"&&item.roasted!=="未知";
  return (on?"烘焙于 ":"烘焙日期：")+item.roasted;
}
// 老豆卡有时用连续空格把庄园和豆名撑成两行。只在有独立豆名时拆分。
function estateName(bean,country){
  let name=bean.trim();
  if(country&&name.startsWith(country))name=name.slice(country.length).trim();
  const pair=name.match(/^(.+?庄园)\s*([\p{L}\p{N}"“「『《].*)$/u);
  return pair?{estate:pair[1],bean:pair[2]}:null;
}
function composeFields(fields){
  const {country,useTitle,variety,altitude,origin}=fields;
  const prefixPair=!useTitle&&estateName(fields.bean,country);
  const inferred=prefixPair&&(!fields.estate||prefixPair.estate===fields.estate)?prefixPair:null;
  const estate=fields.estate||inferred?.estate||"";
  const bean=inferred?.bean||fields.bean;
  const prefix=country&&bean&&!useTitle&&!bean.startsWith(country)?country+" ":"";
  const title=prefix+bean;
  const varietyText=splitVariety(variety).join("/"),height=formatAltitude(altitude)||altitude;
  const weight=formatWeight(fields.weight||"");
  const combine=parts=>parts.filter(Boolean).join(" · ");
  const label=(key,value)=>value?key+"："+value:"";
  const hasCountry=!useTitle&&country&&title.startsWith(country+" ");
  const captions={
    country:label("国家",country),
    bean:useTitle?bean:label("豆名",hasCountry?title.slice(country.length+1):bean),
    variety:label("品种",varietyText),altitude:label("海拔",height),
    remark:label("备注",origin),weight:label("重量",weight),
    process:label("处理法",fields.process),roast:label("烘焙程度",fields.roast),notes:label("风味",fields.notes)
  };
  captions.origin=combine([useTitle?captions.country:"",captions.variety,captions.altitude,origin,captions.weight]);
  captions.title=combine([hasCountry?captions.country:"",captions.bean]);
  const details={variety:varietyText,altitude:height,remark:origin,weight};
  return {...fields,bean:title,estate,origin:combine([useTitle?country:"",varietyText,height,origin,weight]),captions,details};
}
function labelOptions(){
  return {mm:+$("length").value,dateStyle:$("dateStyle").value,frame:$("frame").checked,headings:$("headings").checked};
}
function readItem(){
  const branded=markMode==="brandMode", useTitle=branded&&$("brandTitle").checked;
  const name=$("brandName").value.trim();
  const item={...labelOptions(),icon:markMode==="icon",branded,useTitle,
    brand:branded&&!useTitle&&!logo?name:"",logo:branded?logo:null};
  for(const k of fieldKeys)item[k]=$(k).value.trim();
  item.notes=readNotes().join(" · ");
  if(useTitle)item.bean=name;
  return composeFields(item);
}
// 未填写标题时只画版式示意，空白预览中不放示例文字或可打印的占位图。
function showLayout(canvas,{w,h},style){
  canvas.width=w;canvas.height=h;
  const g=canvas.getContext("2d",{willReadFrequently:true});
  g.fillStyle="#668077";
  const bar=(x,y,width,height)=>g.fillRect(w*x,h*y,w*width,h*height);
  if(!isB1()&&style===0){
    bar(.04,.18,.44,.26);bar(.07,.63,.38,.15);
    bar(.6,.2,.32,.17);bar(.58,.58,.36,.17);
  }else{
    if(isB1()&&style===0)bar(.37,.08,.26,.12);
    bar(.1,.29,.8,style===2?.32:.2);bar(.22,.69,.56,.1);
  }
}
function showRaster(canvas,img){
  canvas.width=img.width;
  canvas.height=img.height;
  canvas.getContext("2d",{willReadFrequently:true}).putImageData(img,0,0);
}
// 窄屏只显示版式名称；恢复宽屏时按当前内容重新生成缩略图。
const compactLayouts=window.matchMedia?.("(max-width:780px)");
compactLayouts?.addEventListener?.("change",e=>{
  if(!e.matches)renderLayouts(readItem(),paperSize());
});
function renderLayouts(item,paper){
  const wide=isB1();
  const names=wide?["居中徽标","豆名优先","反白标题"]:["经典双栏","居中标题","反白印章"];
  layouts.forEach((b,i)=>{
    b.setAttribute("aria-pressed",String(i===layout));
    b.querySelector("span").textContent=names[i];
    if(compactLayouts?.matches&&compactLayouts.addEventListener)return;
    const canvas=b.querySelector("canvas");
    canvas.style.width=wide?"auto":Math.min(90,paper.mm*1.7)+"%";
    if(!item.bean)showLayout(canvas,paper,i);
    else if(i===layout)showRaster(canvas,raster.img);
    else labelPaint(canvas,item,i);
  });
}
function render(){
  const item=readItem(),paper=paperSize(),mm=paper.mm,label=mm+" mm",wide=isB1();
  $("stockRow").hidden=!wide;$("tapeRow").hidden=wide;
  $("mediaName").textContent=wide?"300 dpi · 间隙纸":"12 mm 标签带";
  $("preview").className=wide?"cardView":"";
  $("layouts").className=wide?"cardLayouts":"";
  $("scale").className=wide?"cardScale":"";
  for(const id of markModes)$(id).setAttribute("aria-pressed",String(id===markMode));
  $("brandOptions").hidden=!item.branded;
  $("frameField").hidden=!item.brand||item.useTitle;
  $("bean").disabled=item.useTitle;
  $("splitEstate").hidden=!item.estate||!!$("estate").value.trim()||item.useTitle;
  $("replaced").hidden=!item.useTitle;
  $("brandField").hidden=$("brandName").hidden=!!logo&&!item.useTitle;
  $("logoName").hidden=!$("brandName").hidden;
  $("logoName").textContent=logo?.name||"";
  $("chooseLogo").textContent=loadingLogo?"正在读取…":logo?"更换 Logo":"选择 Logo";
  $("removeLogo").hidden=!logo&&!loadingLogo&&!logoError;
  $("removeLogo").textContent=loadingLogo?"取消读取":logo?"移除 Logo":"返回文字";
  $("logoNote").textContent=logoError;
  $("logoNote").hidden=!logoError;
  $("millis").textContent=label;
  $("measure").textContent=wide?paper.name:label;
  $("length").style.setProperty("--fill",((mm-30)/70*100)+"%");
  $("length").setAttribute("aria-valuetext",label);
  $("dimensions").textContent=paper.w+" × "+paper.h+" 点";
  const scale=$("scale");
  scale.style.width=wide?"90%":Math.min(94,mm*1.76)+"%";
  scale.style.maxWidth=wide?"calc(var(--cardHeight) * "+(paper.w/paper.h)+")":"100%";
  document.querySelector(".tape").style.aspectRatio=wide?paper.w+" / "+paper.h:mm+" / 12";
  const ticks=$("ticks");
  if(ticks.childElementCount!==mm+1){
    ticks.replaceChildren();
    for(let i=0;i<=mm;i++){
      const tick=document.createElement("i");
      tick.style.left=i*100/mm+"%";
      tick.className=i===mm||i%10===0?"major":i%5===0?"fifth":"";
      ticks.append(tick);
    }
  }
  $("emptyLabel").hidden=!!item.bean;
  $("emptyLabel").textContent=item.useTitle?"填写品牌名或载入豆卡":"填写豆名或载入豆卡";
  if(!item.bean){
    $("preview").width=paper.w;$("preview").height=paper.h;
    raster=null;
  }else raster=labelPaint($("preview"),item,layout);
  renderLayouts(item,paper);
  const marker=item.icon?"咖啡豆图标":item.logo?"品牌 Logo":item.brand;
  $("preview").setAttribute("aria-label",item.bean?"标签点阵 · "+[marker,...keys.map(k=>k==="roasted"?dateText(item):item[k])].filter(Boolean).join("，"):"空白豆卡");
  const heights=typeHeights[profile];
  issue=item.weight&&!item.details.weight?"重量请填正数，如 20、12.5g 或 1kg，也可以留空。":
    item.branded&&loadingLogo?"正在处理 Logo，请稍候。":
    item.branded&&logoError?"请重新选择 Logo 或返回文字模式。":
    raster?.logoBlank?"Logo 缩小后无法辨认，请换用线条较粗的深色图案。":
    item.branded&&(item.useTitle?!item.bean:!item.brand&&!item.logo)?(item.useTitle?"请填写品牌名。":"请输入品牌名或选择 Logo。"):
    !item.bean?"请填写咖啡豆名称。":raster.overflow?"当前版式放不下所有文字，请换大尺寸标签或缩短内容。":
    raster.minHeight<heights.min?"文字过小，可能无法辨认。请换大尺寸标签、切换版式或精简内容。":"";
  const warning=!raster?"":issue||(raster.minHeight<heights.warn?"部分文字较小，建议换大尺寸标签或精简内容。":"");
  const wraps=raster?[[raster.brandLines,"品牌"],[raster.titleLines,item.useTitle?"品牌标题":"豆名"],[raster.methodLines,"处理方式"]]
    .filter(([lines])=>lines.length>1).map(([lines,name])=>name+" "+lines.length+" 行"):[];
  $("wrapInfo").hidden=!!issue||!wraps.length;
  $("wrapInfo").textContent=wraps.length?wraps.join(" · ")+" · 最小字高约 "+Math.round(raster.minHeight)+" 点":"";
  const hint=raster?.problemField||(raster?.problemText?
    "「"+raster.problemText.slice(0,12)+(raster.problemText.length>12?"…":"")+"」":"");
  const layoutWarning=warning&&raster&&!raster.logoBlank&&(raster.overflow||raster.minHeight<heights.warn);
  $("previewWarning").textContent=(layoutWarning&&hint?"请检查"+hint+"。":"")+
    (warning||(!raster&&canSaveDesign()?issue:""));
  $("previewWarning").hidden=!$("previewWarning").textContent;
  $("warning").textContent=$("previewWarning").textContent;
  $("warning").hidden=$("previewWarning").hidden;
  $("zoomOpen").hidden=!raster;
  $("zoomOpen").disabled=locked;
  $("tape").setAttribute("aria-disabled",String(!raster));
  $("paperStatus").hidden=!!originalDesign||!wide||$("stock").value===preferredStock;
  $("stockDefault").hidden=$("paperStatus").hidden;
  $("paperStatus").textContent=wide?"临时纸型 "+paper.name+" · 常用 "+preferredStock.replace("x"," × ")+" mm":"";
  if(activeCard)showCardState(cardSignature(item));
  sync();
}
$("fields").oninput=e=>{
  if($("feedback").dataset.state==="ok")$("feedback").hidden=true;
  // 日期控件在各自的 input 处理函数中同步日期并重绘，Logo 等待文件解码。
  if(!["calendar","withYear","unknownDate","logoFile"].includes(e?.target?.id))render();
};
$("splitEstate").onclick=()=>{
  if(locked||pendingJob||$("bean").disabled||$("estate").value.trim())return;
  const pair=estateName($("bean").value,$("country").value.trim());
  if(!pair)return;
  captureUndo("拆分庄园");
  $("estate").value=pair.estate;
  $("bean").value=pair.bean;
  render();
};
for(const id of markModes)$(id).onclick=()=>{
  markMode=id;render();
  if(id==="brandMode"&&!$("brandName").hidden)$("brandName").select();
};
function clearLogo(){
  ++logoVersion;loadingLogo=false;logo=null;logoError="";$("logoFile").value="";
}
$("chooseLogo").onclick=()=>$("logoFile").click();
$("removeLogo").onclick=()=>{clearLogo();render()};
$("logoFile").onchange=async()=>{
  const file=$("logoFile").files[0];
  if(!file)return;
  $("logoFile").value="";
  const version=++logoVersion;
  logoError="";loadingLogo=true;render();
  let bitmap;
  try{
    if(!["image/png","image/jpeg","image/webp"].includes(file.type))throw Error("请选择 PNG、JPEG 或 WebP 图片。");
    bitmap=await createImageBitmap(file);
    if(version!==logoVersion)return;
    logo={...logoBitmap(bitmap),name:file.name};
  }catch(e){
    if(version===logoVersion)logoError=bitmap||e.name==="Error"?e.message:"无法读取图片，请换一张 PNG、JPEG 或 WebP。";
  }finally{
    bitmap?.close();
    if(version===logoVersion){loadingLogo=false;render()}
  }
};
function switchProfile(next){
  if(profile===next||locked||pendingJob)return;
  disconnect();
  profiles[profile]=layout;
  profile=next;
  $("copies").value="1";
  layout=profiles[profile];
  $("fallback").hidden=true;
  render();
  message(!supported?"当前可编辑和导出 PNG，网页蓝牙不可用。":isB1()?"请按纸卷规格选择黑白间隙纸，再连接 B1 Pro。":"请装好 12 mm 标签带，再选择 LP0034B。");
}
$("lpSwitch").onclick=()=>switchProfile("supvan");
$("b1Switch").onclick=()=>switchProfile("b1pro");
function changePaper(){
  $("copies").value="1";render();
}
$("stock").onchange=()=>{
  preferredStock=$("stock").value;changePaper();
  message("纸型已改为 "+paperSize().name+"，份数已恢复为 1 张。请核对实际纸卷。","ok");
};
$("stockDefault").onclick=()=>$("stock").dispatchEvent(new Event("change",{bubbles:true}));
$("rollRefresh").onclick=refreshRoll;
$("rollRemember").onclick=rememberRoll;
$("rollMatch").onclick=()=>{
  if(!locked&&!pendingJob&&isB1()&&selected)setConnectedRoll(currentRoll);
};
function previewStock(){
  const value=$("stockWidth").value.trim()+"x"+$("stockHeight").value.trim();
  const paper=stockSize(value);
  $("stockApply").disabled=!paper;
  $("stockInfo").textContent=paper?paper.name+" · "+paper.w+" × "+paper.h+" 点":
    "请输入整数，宽 20–50 mm，高 8–350 mm。";
  return paper?value:null;
}
$("stockEdit").onclick=()=>{
  if(!isB1()||locked||pendingJob)return;
  const {mm,tall}=paperSize();
  $("stockWidth").value=mm;
  $("stockHeight").value=tall;
  previewStock();
  $("stockDialog").showModal();
};
$("stockForm").oninput=previewStock;
$("stockCancel").onclick=()=>$("stockDialog").close();
$("stockForm").onsubmit=e=>{
  e.preventDefault();
  const value=previewStock();
  if(!value||locked||pendingJob||!isB1())return;
  setStock(value);
  $("stockDialog").close();
  $("stock").dispatchEvent(new Event("change",{bubbles:true}));
};
$("length").oninput=changePaper;
$("headings").oninput=render;
function jumpToPanel(id){
  const panel=$(id);
  panel.focus({preventScroll:true});
  panel.scrollIntoView({block:"start"});
}
$("toSettings").onclick=()=>jumpToPanel("printSettings");
$("toPreview").onclick=()=>jumpToPanel("previewPanel");
layouts.forEach((b,i)=>b.onclick=()=>{layout=i;render()});
$("minus").onclick=()=>{$("length").stepDown();changePaper()};
$("plus").onclick=()=>{$("length").stepUp();changePaper()};
$("reset").onclick=()=>{
  if(!originalDesign||cardBlocked())return;
  captureUndo("恢复原样");
  replaceDesign(originalDesign);
  detachCard(true);
};
$("save").onclick=()=>{
  render();
  if(issue)return;
  const name=readItem().bean.replace(/[\\/:*?"<>|\x00-\x1f]/g,"_");
  const a=$("download");
  a.download=name+"-"+paperSize().name.replace(/ /g,"")+"-"+raster.img.width+"x"+raster.img.height+".png";
  a.href=$("preview").toDataURL("image/png");
  $("pngFile").src=a.href;
  $("pngSpec").textContent=raster.img.width+" × "+raster.img.height+" 像素 · "+paperSize().name+" 版式";
  $("png").showModal();
};
$("pngClose").onclick=$("returnEdit").onclick=()=>$("png").close();
$("info").onclick=()=>$("help").showModal();
$("close").onclick=()=>$("help").close();
$("showLog").onclick=()=>showLog($("diagnosis").hidden);
$("copy").onclick=async()=>{
  try{
    await navigator.clipboard.writeText($("log").textContent);
    $("copy").textContent="已复制";
  }catch{
    const range=document.createRange();
    range.selectNodeContents($("log"));
    window.getSelection().removeAllRanges();window.getSelection().addRange(range);
    $("copy").textContent="请手动复制";
  }
  setTimeout(()=>$("copy").textContent="复制日志",2400);
};
function clearJob(){
  pendingJob=null;
  if($("confirmPrint").open)$("confirmPrint").close();
}
function disconnect(){
  clearJob();
  releaseIdleB1("取消选择");
  if(link)link.close();
  currentRoll=null;currentBattery=null;
  link=null;selected=null;sync();
}
// 两种机型都不排队延迟打印。硕方维持每次操作使用独立连接。
async function usePrinter(d,action,job=null){
  if(link)throw Error("当前页面正在通信");
  if(isB1())return useB1(d,action,job);
  const createSession=()=>{
    const current=new Printer(d,log,e=>log("连接异常 · "+e.message));
    current.trace=trace;
    return current;
  };
  let session=link=createSession();
  const once=async()=>{
    const no=++sessionNo,began=Date.now();
    trace("会话 "+no+" · 开始连接");
    try{
      await session.open();
      return await action(session);
    }finally{
      trace("会话 "+no+" · "+(Date.now()-began)+" ms · 末次状态 "+(session.lastStatus||"未收到"));
      session.close();
      if(session.owned)log("本页蓝牙会话结束");
    }
  };
  const run=async()=>{
    try{return await once()}
    catch(e){
      // 首条 0x11 和首张 0x12 共用一次机会。复查仍在原跨页锁内，直接调用 once，不递归。
      if(!(e instanceof BleTimeout)||!e.missingCheck)throw e;
      if(job?(job.profile!=="supvan"||job.completed!==0||job.started||job.commitSent):e.opcode!==0x11)throw e;
      const eligible=()=>link===session&&!isB1()&&!document.hidden&&
        (!job||(selected===d&&job.device===d&&!job.stopAfter&&!job.backgrounded));
      if(!eligible())throw e;
      const text=(e.opcode===0x11?"首次状态查询":"设备检查")+"未收到回复。正在重连同一台打印机复查一次…";
      trace(text);message(text);log(text);
      await sleep(600);
      if(!eligible())throw Error("设备复查已取消，未启动打印");
      session=link=createSession();
      if(job)job.canRecheck=eligible;
      return once();
    }
  };
  try{
    let entered=false;
    try{
      if(navigator.locks?.request){
        return await navigator.locks.request("supvan-lp0034:"+(d.id||PREFIX),{ifAvailable:true},async grant=>{
          entered=true;
          if(!grant)throw Error("另一个豆签页面正在使用这台打印机。请等它完成，当前操作未排队");
          return run();
        });
      }
    }catch(e){
      if(entered||e.name!=="SecurityError")throw e;
    }
    log("浏览器未提供跨页锁，使用短连接");
    return await run();
  }finally{
    if(link===session)link=null;
  }
}
function failure(e,job=null){
  disconnect();
  let why=String(e?.message||e).replace(/[。.]$/,"");
  if(/Unsupported device/i.test(why)){
    log((e.name||"Error")+" · "+e.message);
    why="无法建立 BLE 连接，可能选中了同名的经典蓝牙设备。请先断开旧标签页和其他应用，再点「连接打印机」";
  }else if(!job&&e.name==="SecurityError"){
    log(e.name+" · "+e.message);
    why="浏览器拒绝访问蓝牙。请检查附近设备权限和网页蓝牙权限。如果本地文件受限，可在 Mac 的 Chrome 中打开或使用 HTTPS 页面";
  }
  let detail="未发送新的打印任务。";
  if(job){
    const done=job.completed||0;
    detail=outcome(job);
    if(job.started&&(job.profile!=="b1pro"||job.imageAttempted)){
      const packets=job.profile==="supvan"?
        "已收到 "+(job.acknowledged||0)+" / "+job.packets+" 个图像包应答。":
        "已写入 "+(job.sent||0)+" / "+job.rows.length+" 个图像包。";
      detail+=packets+(job.commitSent?job.phase+"。":"尚未提交图像。");
      if(job.profile==="supvan"){
        if(job.blocks.length>1)detail+="已应答 "+job.committed+" / "+job.blocks.length+" 块。";
        detail+="请先检查出纸，勿重复提交。若仍停在「蓝牙打印中」，请按机身【取消】键，待空闲后再连接。";
      }
      recordPending(job,detail);
      if(job.memoryOnly)detail+="本机存储不可用，请在离开页面前核对。";
    }else if(job.profile==="supvan"){
      detail="已完成 "+done+" / "+job.copies+" 张，后续已停止。第 "+(done+1)+" 张尚未开始。";
    }
  }
  if(e instanceof BleTimeout&&e.preflight&&!job?.started){
    detail+="请确认打印机空闲、屏幕没有提示，关闭其他打印应用后重新连接。";
  }
  trace("已中止 · "+why+"。"+detail);
  log("已中止 · "+why+"。"+detail);
  message(why+"。"+detail+"可复制下方通信日志。","error");
  showLog(true);
}
async function connect(byName=false){
  if(locked||!supported)return false;
  locked=true;sync();
  resetSummary("选机检查");
  $("fallback").hidden=true;
  message(isB1()?"请选择自己的 B1 Pro，连接后将核对型号。":"请在蓝牙列表选择自己的 LP0034B 设备。");
  let picked=false;
  try{
    log("本地版 "+APP_VERSION+" · 搜索 "+(isB1()?"B1 Pro":"LP0034B"+(byName?"（仅名称）":" + FEE7")));
    const d=await navigator.bluetooth.requestDevice(chooseOptions(byName));
    picked=true;
    if(!matchesDevice(d))throw Error("所选设备与 "+printerName()+" 不匹配");
    log("已选择 "+printerName());
    message("正在连接并检查设备…");
    const roll=await usePrinter(d,async p=>{
      if(isB1())return p.inspectRoll();
      requireIdle(await p.status());
      p.assertLive();
    });
    log("状态检查通过");
    selected=d;
    if(isB1())setConnectedRoll(roll);
    else message("设备已选定，已释放蓝牙连接。确认打印时会重新连接并检查状态。","ok");
    return true;
  }catch(e){
    if(!picked&&e.name==="NotFoundError"){
      log("未选择设备");
      message("未选择打印机。若列表为空，请先断开旧标签页和其他应用，确认打印机已开机。");
    }
    else failure(e);
    if(!isB1()&&!byName&&!picked&&e.name!=="SecurityError"){$("fallback").hidden=false;showLog(true)}
    return false;
  }finally{locked=false;sync()}
}
$("connect").onclick=async()=>{
  if(locked)return;
  if(selected){disconnect();log("取消选择");message("已取消选择，设计内容保留在当前页面。");return}
  await connect();
};
$("byName").onclick=()=>{if(!selected&&!locked&&!$("fallback").hidden)return connect(true)};
$("print").onclick=async()=>{
  if(locked||pendingJob||!supported)return;
  if(document.hidden){message("请回到前台再发起打印。","error");return}
  render();
  if(issue||!readCopies())return;
  if(!selected&&!await connect())return;
  if(!matchesDevice(selected)||document.hidden)return;
  // 首次连接可能因为纸卷尺寸变化重排点阵并重置份数。
  const copies=readCopies();
  if(issue||!copies)return;
  const paper=paperSize();
  if(isB1()){
    const stock=$("stock").value,mismatch=rollMismatch(currentRoll,stock);
    if(mismatch){message(mismatch,"error");return}
    let rows;
    try{rows=niimRows(raster.img)}catch(e){message(e.message,"error");return}
    pendingJob={profile,device:selected,paper,copies,stock,roll:currentRoll,rows,packets:rows.length,started:false};
  }else{
    const pixels=packColumns(raster.img.data);
    if(!pixels.some(v=>v)){message("标签为空，请检查设计内容。","error");return}
    const blocks=prepare(pixels);
    const packets=blocks.reduce((n,b)=>n+b.length-2,0);
    pendingJob={profile,device:selected,paper,copies,blocks,packets,started:false};
  }
  const proof=$("proof");
  showRaster(proof,raster.img);
  proof.parentElement.style.aspectRatio=paper.mm+" / "+paper.tall;
  proof.parentElement.style.width=isB1()?"min(100%, "+Math.round(300*paper.w/paper.h)+"px, "+(36*paper.w/paper.h)+"dvh)":Math.min(100,paper.mm*2)+"%";
  $("sendText").textContent="确认打印 "+copies+" 张";
  $("spec").textContent=paper.name+" · "+copies+" 张";
  $("printModel").textContent=printerName();
  showPreviousResult();
  const repeat=copies===1?"":isB1()?"全部份数会一次提交，断开蓝牙后仍可能继续打印。":"逐张发送，可点「本张后停止」。";
  $("confirmRoll").hidden=!isB1();
  if(isB1()){
    const low=lowPaper(currentRoll,copies);
    $("confirmRoll").dataset.warn=String(low||!rollStock(currentRoll));
    $("confirmRoll").textContent=(rollStock(currentRoll)?"纸卷尺寸已匹配":"尺寸未识别，请手动核对")+" · "+rollCount(currentRoll)+(low?"。"+lowPaperText:"");
  }
  $("paperHint").textContent=(isB1()?"黑白间隙纸，浓度 3。打印前将复查纸卷。":"请装好 12 mm 标签带。首次检查超时可重连复查一次。")+repeat+"异常时不会自动重打。";
  $("target").textContent=selected.name.trim();
  sync();
  $("confirmPrint").showModal();
  $("confirmBody").scrollTop=0;
};
$("cancel").onclick=()=>{clearJob();sync()};
$("confirmPrint").oncancel=()=>{pendingJob=null;sync()};
$("send").onclick=async()=>{
  if(locked||!pendingJob||!$("confirmPrint").open)return;
  const job=pendingJob;
  clearJob();
  if(document.hidden){sync();message("页面已转入后台，未启动打印。","error");return}
  if(profile!==job.profile||!matchesDevice(selected)||selected!==job.device){
    failure(Error("所选打印机已改变，请重新选择"));return;
  }
  job.id=Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
  job.time=new Date().toLocaleString();
  runningJob=job;locked=true;sync();
  resetSummary(job.paper.name+" · "+job.copies+" 张 · 每张 "+job.packets+" 包");
  const batch=job.copies>1, b1=job.profile==="b1pro", stop=$("stopBatch");
  log("确认 "+job.copies+" 张 · "+job.paper.name+" · 每张图像 "+job.packets+" 包");
  if(batch&&!b1){
    stop.disabled=false;
    stop.textContent="本张后停止";
    stop.onclick=()=>{
      job.stopAfter=true;
      stop.disabled=true;
      stop.textContent="即将停止";
      syncRunBar("已请求停止，等待当前任务确认…");
      log("已要求本张后停止");
    };
  }
  function progress(text){
    if(batch){
      const count=(b1?job.completed:job.completed+1)+"/"+job.copies;
      $("printText").textContent=b1?"已确认 "+count:"第 "+count+" 张";
      if(!b1){
        text="第 "+count+" 张 · "+text;
        stop.hidden=job.completed+1===job.copies;
        $("save").hidden=!stop.hidden;
      }
    }
    message(text);log(text);
  }
  try{
    message(b1&&hasB1Connection(job.device)?"正在复查打印机和纸卷…":"正在重新连接打印机…");
    await usePrinter(job.device,p=>p.printJob(job,progress),job);
    if(b1&&currentRoll?.remaining!=null)
      currentRoll={...currentRoll,remaining:Math.max(0,currentRoll.remaining-job.completed)};
    const result=job.completed<job.copies?(job.backgrounded?"页面曾切到后台。":"")+"已停止连打，已完成 "+job.completed+" / "+job.copies+" 张，未启动 "+(job.copies-job.completed)+" 张。":
      b1?"B1 Pro 已确认 "+job.completed+" 张并结束任务。":"已提交 "+job.completed+" 张，打印机已回到空闲状态。";
    trace(result);log(result);
    message(result+(b1&&hasB1Connection(job.device)?"":"已释放连接，")+"请核对实际出纸和方向。","ok");
  }catch(e){
    if(e instanceof RollChanged&&!job.started){
      const text="未启动打印。"+e.message;
      trace(text);log(text);message(text,"error");
    }else failure(e,job);
  }
  finally{
    stop.onclick=null;stop.hidden=true;$("save").hidden=false;
    $("copies").value="1";
    runningJob=null;locked=false;syncRunBar("");sync();
    $("feedback").hidden=false;
  }
};
window.addEventListener("pagehide",disconnect);
window.addEventListener("beforeunload",e=>{
  if(locked&&link?.printing){e.preventDefault();e.returnValue=true}
});
render();
if(!supported){
  $("browserNote").textContent=unavailable;
  $("browserNote").hidden=false;
  message("当前可离线编辑和保存 PNG。蓝牙打印不可用。");
}
