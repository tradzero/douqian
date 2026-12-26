// 只在当前页保留最近一次替换前的编辑状态，既不存储也不写入导出的页面。
let undoEdit=null;
function clearUndo(){
  undoEdit=null;
  $("undoBar").hidden=true;
}
function captureUndo(action){
  if(!activeCard&&!logo&&![...fieldKeys,"brandName","newNote"].some(id=>$(id).value.trim()))return;
  const {values,settings}=captureDesign(false);
  values.brandName=$("brandName").value;
  settings.logo="";
  undoEdit={values,settings,activeCard,logo,dirty:hasUnsavedCard(),baseline:cardBaseline};
  $("undoHint").textContent=action+"前的内容已暂存";
  $("undoBar").hidden=false;
}
$("undoEdit").onclick=async()=>{
  if(!undoEdit||cardBlocked())return;
  if(!await askCard("撤销替换？","恢复上一次替换前的内容和版式，之后的编辑会被放弃。","撤销替换"))return;
  if(!undoEdit||cardBlocked())return;
  const saved=undoEdit;
  if(profile!==saved.settings.profile){disconnect();$("fallback").hidden=true}
  clearUndo();clearLogo();detachCard(false);
  for(const [id,val] of Object.entries(saved.values))$(id).value=val;
  $("copies").value="1";
  refreshWidgets();
  restoreDesign(saved.settings,saved.logo);
  activeCard=saved.activeCard;
  cardBaseline=saved.dirty?saved.baseline:cardSignature();
  if(activeCard)showCardState();
  message("已撤销替换，打印份数已恢复为 1 张。","ok");
};
function chooseCardPaper(current,saved){
  const dialog=$("paperDialog");
  $("paperCurrent").textContent="沿用当前 "+current.replace("x"," × ")+" mm";
  $("paperSaved").textContent="使用豆卡 "+saved.replace("x"," × ")+" mm";
  return new Promise(resolve=>{
    function finish(value){dialog.close();resolve(value)}
    $("paperCurrent").onclick=()=>finish(current);
    $("paperSaved").onclick=()=>finish(saved);
    $("paperCancel").onclick=()=>finish(null);
    dialog.oncancel=()=>resolve(null);
    dialog.showModal();
  });
}
function setZoom(scale){
  const image=$("zoomImage");
  const area=$("zoomArea");
  const ratio=scale||Math.min((area.clientWidth-24)/raster.img.width,(area.clientHeight-24)/raster.img.height);
  image.style.width=Math.max(1,Math.round(raster.img.width*ratio))+"px";
  area.scrollTop=area.scrollLeft=0;
  ["zoomFit","zoomOne","zoomTwo"].forEach((key,i)=>$(key).setAttribute("aria-pressed",String(scale===i)));
}
function openZoom(){
  if(!raster||locked||pendingJob||$("zoomDialog").open)return;
  $("zoomInfo").textContent=[printerName(),paperSize().name,$("dimensions").textContent,readCopies()?readCopies()+" 张":"份数无效"].join(" · ")+(issue?" · 草稿预览，暂不可打印":"");
  $("zoomImage").src=$("preview").toDataURL("image/png");
  $("zoomDialog").showModal();setZoom(0);
}
$("tape").onclick=$("zoomOpen").onclick=openZoom;
$("zoomFit").onclick=()=>setZoom(0);
$("zoomOne").onclick=()=>setZoom(1);
$("zoomTwo").onclick=()=>setZoom(2);
$("zoomClose").onclick=()=>$("zoomDialog").close();
initSafety();
