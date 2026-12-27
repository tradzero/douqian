// 载入、撤销和恢复原样共用表单恢复流程。豆卡库的原卡标记由调用方处理。
function replaceDesign(settings,values,readyLogo){
  if(profile!==settings.profile){disconnect();$("fallback").hidden=true}
  clearLogo();
  for(const id of designFields)$(id).value=values?values[id]:$(id).defaultValue;
  $("copies").value="1";
  refreshWidgets();
  restoreDesign(settings,readyLogo);
}
function restoreDesign(saved,readyLogo=null){
  profile=saved.profile==="b1pro"?"b1pro":"supvan";
  setStock(saved.stock||"50x30");
  if(supported)message(isB1()?"请核对间隙纸尺寸，再连接精臣 B1 Pro。":"请装好 12 mm 标签带，再选择 LP0034B。");
  layout=saved.layout;
  $("frame").checked=saved.frame!==false;
  $("headings").checked=saved.headings!==false;
  markMode=saved.mode;
  $("brandTitle").checked=saved.brandTitle;
  $("dateStyle").value=saved.dateStyle;
  if(saved.calendar)$("calendar").value=saved.calendar;
  if(readyLogo)logo=readyLogo;
  else if(saved.logo){
    const version=++logoVersion,image=new Image();
    loadingLogo=true;
    image.onload=()=>{
      if(version!==logoVersion)return;
      try{logo={...logoBitmap(image),name:"已保存的 Logo"}}
      catch(e){logoError=e.message}
      loadingLogo=false;render();
    };
    image.onerror=()=>{
      if(version!==logoVersion)return;
      loadingLogo=false;logoError="无法读取已保存的 Logo，请重新选择。";render();
    };
    image.src=saved.logo;
  }
  render();
}
// 明确列出可保存的字段，两个入口都不包含蓝牙信息、日志、份数或粘贴原文。
function captureDesign(withImage=true,item=readItem()){
  const values={};
  for(const id of fieldKeys)values[id]=$(id).value;
  values.notes=item.notes;
  values.length=$("length").value;
  values.brandName=item.branded&&(!item.logo||item.useTitle)?$("brandName").value:"";
  const settings={layout,profile,frame:item.frame,headings:item.headings,stock:$("stock").value,mode:markMode,
    brandTitle:item.useTitle,dateStyle:item.dateStyle,calendar:$("calendar").value,
    logo:withImage?(item.logo?.source.toDataURL("image/png")||""):(item.branded?logoVersion:0)};
  return {values,settings};
}
function exportDesign(item=readItem()){
  const page=portableTemplate.cloneNode(true),field=id=>page.querySelector("#"+id);
  for(const node of page.querySelectorAll("[data-pwa]"))node.remove();
  const csp=page.querySelector('meta[http-equiv="Content-Security-Policy"]');
  if(csp?.dataset.portable){
    csp.content=csp.dataset.portable;
    delete csp.dataset.portable;
  }
  const {values,settings}=captureDesign(true,item);
  for(const [id,value] of Object.entries(values))field(id).setAttribute("value",value);
  field("bootNote").dataset.design=JSON.stringify(settings);
  field("staticLabel").removeAttribute("src");
  field("staticLabel").hidden=!!issue;
  if(!issue)field("staticLabel").src=$("preview").toDataURL("image/png");
  page.querySelector("title").textContent=(item.bean||"未命名草稿")+" · 豆签 v"+APP_VERSION+" β";
  field("reset").hidden=false;
  field("transferHint").hidden=true;
  return "<!doctype html>\n"+page.outerHTML;
}
let designUrl="";
function releaseDownload(){
  if(designUrl)URL.revokeObjectURL(designUrl);
  designUrl="";
}
$("savePage").onclick=()=>{
  if(locked||loadingLogo||pendingJob)return;
  render();
  if(!canSaveDesign())return;
  releaseDownload();
  try{
    const link=$("downloadPage");
    const item=readItem();
    const name=(item.bean||"未命名草稿").replace(/[\\/:*?"<>|\x00-\x1f]/g,"_");
    designUrl=URL.createObjectURL(new Blob([exportDesign(item)],{type:"text/html;charset=utf-8"}));
    link.download="豆签-"+name+"-"+paperSize().name.replace(/ /g,"")+".html";
    link.href=designUrl;
    $("portable").showModal();
  }catch(e){message("无法保存网页，请尝试在 Chrome 中打开文件。"+e.message,"error")}
};
$("portableClose").onclick=$("portableBack").onclick=()=>$("portable").close();
$("portable").onclose=releaseDownload;
if(originalDesign)restoreDesign(originalDesign);
$("bootNote").hidden=true;
