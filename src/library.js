// 豆卡与离线程序缓存分开，升级页面时保留。只在用户打开豆卡库或保存时访问。
const drawer=$("cardDrawer"),cardEditor=$("cardEditor"),cardAsk=$("cardAsk");
let cardBaseline="",savedCards=[],cardBusy=false,libraryRead=0;
const cardSignature=()=>JSON.stringify(captureDesign(false));
window.addEventListener("DOMContentLoaded",()=>{cardBaseline=cardSignature()});
function hasUnsavedCard(){
  if(!activeCard&&!logo&&![...fieldKeys,"brandName","newNote"].some(id=>$(id).value.trim()))return false;
  return cardSignature()!==cardBaseline;
}
$("newCard").onclick=async()=>{
  if(cardBlocked())return;
  if(hasUnsavedCard()&&!await askCard("新建豆卡？","当前修改还没保存。新建会清空编辑内容，已保存的豆卡和标签都会保留。","放弃修改并新建",true))return;
  if(cardBlocked())return;
  clearUndo();
  for(const id of [...fieldKeys,"brandName","pasteText","customChoice"])$(id).value="";
  $("copies").value="1";
  $("brandTitle").checked=false;
  markMode="icon";
  clearLogo();
  refreshWidgets();
  detachCard(true);
  render();
  message("已新建空白豆卡。","ok");
};
function detachCard(clean){
  activeCard=null;
  cardBaseline=clean?cardSignature():"";
  $("cardStatus").hidden=true;
  $("cardStatus").textContent="";
}
function showCardState(){
  $("cardStatus").hidden=false;
  $("cardStatus").textContent=(cardSignature()===cardBaseline?"已保存 · ":"修改未保存 · ")+activeCard.name;
  if(activeCard.draft&&cardSignature()===cardBaseline)$("cardStatus").textContent="已存草稿 · "+activeCard.name;
}
function selectCard(card){
  activeCard={id:card.id,revision:card.revision,name:card.name,draft:!!card.draft};
  cardBaseline=cardSignature();
  showCardState();
}
function cardFailure(e){
  if(e.name==="QuotaExceededError")return "本机存储空间不足，未保存。可以先另存 HTML 备份。";
  if(e.name==="Error")return e.message;
  return "无法访问本机豆卡库。请使用允许保存网站数据的浏览器，也可以另存 HTML。";
}
async function cardStore(action,ref,data){
  const db=await new Promise((resolve,reject)=>{
    if(!window.indexedDB)throw Error("当前浏览器不支持本地豆卡库。可以使用「另存 HTML」。");
    const req=indexedDB.open("beanpress:cards:"+beanScope(),1);
    req.onupgradeneeded=()=>req.result.createObjectStore("cards",{keyPath:"id",autoIncrement:true});
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(Error("请关闭其他豆签窗口，再打开豆卡库。"));
  });
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction("cards",action==="list"||action==="read"?"readonly":"readwrite");
      const store=tx.objectStore("cards");
      let result,conflict;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(conflict||tx.error||Error("豆卡操作未完成。"));
      if(action==="list"){
        result=[];
        const request=store.openCursor();
        request.onsuccess=()=>{
          const cursor=request.result;
          if(!cursor)return;
          const card=cursor.value;
          // 列表只保留缩略图和文字，不同时保留整库的 Logo。
          delete card.settings.logo;
          result.push(card);
          cursor.continue();
        };
      }else if(action==="add"){
        const req=store.add(data);
        req.onsuccess=()=>{result={...data,id:req.result}};
      }else{
        // 在同一个事务中核对版本，避免覆盖另一个标签页刚刚保存的修改。
        const req=store.get(ref.id);
        req.onsuccess=()=>{
          if(!req.result||req.result.revision!==ref.revision){
            conflict=Error("这张豆卡已在其他页面更改或删除。请重新打开豆卡库，或将当前内容另存新卡。");
            tx.abort();return;
          }
          if(action==="read")result=req.result;
          if(action==="remove")store.delete(ref.id);
          if(action==="update"){result={...data,id:ref.id};store.put(result)}
        };
      }
    });
  }finally{db.close()}
}
function cardNode(tag,cls,text){
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(text!==undefined)el.textContent=text;
  return el;
}
function libraryNotice(text,error=false){
  $("libraryNotice").textContent=text;
  $("libraryNotice").dataset.error=String(error);
}
function displayCards(){
  const query=$("cardSearch").value.trim().toLowerCase().split(/\s+/);
  const list=$("cardList");
  list.replaceChildren();
  let count=0;
  for(const card of savedCards){
    const v=card.values,search=[card.name,...Object.values(v)].join(" ").toLowerCase();
    if(!query.every(term=>search.includes(term)))continue;
    count++;
    const current=card.id===activeCard?.id;
    const row=cardNode("article","savedCard"+(current?" current":""));
    const top=cardNode("div","savedCardTop");
    top.append(cardNode("b","",card.name));
    if(card.draft)top.append(cardNode("small","","草稿"));
    if(current)top.append(cardNode("small","","当前"));
    const summary=[v.brandName,v.country,v.estate,v.roast,typeof v.weight==="string"&&formatWeight(v.weight),v.roasted?"烘焙 "+v.roasted:""].filter(Boolean).join(" · ");
    const preview=cardNode("button","cardProof");
    preview.setAttribute("aria-label","打开豆卡 "+card.name);
    const img=cardNode("img");img.alt="";img.loading="lazy";img.src=card.preview;
    if(card.preview)preview.append(img);
    else preview.append(cardNode("small","","未完成 · 点此编辑草稿"));
    const foot=cardNode("div","savedCardFoot");
    const size=card.settings.profile==="b1pro"?"精臣 · "+card.settings.stock.replace("x"," × "):"硕方 · "+v.length+" × 12";
    const load=cardNode("button","cardLoad","载入"),remove=cardNode("button","cardRemove","删除");
    load.onclick=preview.onclick=()=>loadCard(card);
    remove.onclick=()=>removeCard(card);
    foot.append(cardNode("small","",size+" mm"),remove,load);
    row.append(top);
    if(summary)row.append(cardNode("small","savedSummary",summary));
    row.append(preview,foot);
    list.append(row);
  }
  $("cardCount").textContent=count===savedCards.length?count+" 张":count+" / "+savedCards.length;
  libraryNotice(count?"":savedCards.length?"没有找到匹配的豆卡。":"还没有保存豆卡\n点下方「保存当前豆卡」，下次就能在这里打开。");
}
async function refreshLibrary(){
  const token=++libraryRead;
  $("cardSearch").disabled=true;
  $("cardCount").textContent="…";
  $("cardList").replaceChildren();
  libraryNotice("正在读取豆卡…");
  try{
    const cards=await cardStore("list");
    if(!drawer.open||token!==libraryRead)return;
    savedCards=cards.sort((a,b)=>b.updated-a.updated||b.id-a.id);
    $("cardSearch").disabled=false;
    displayCards();
  }catch(e){
    if(drawer.open&&token===libraryRead)libraryNotice(cardFailure(e),true);
  }
}
function cardBlocked(){
  return cardBusy||locked||loadingLogo||!!pendingJob;
}
$("libraryOpen").onclick=()=>{
  if(cardBlocked())return;
  $("cardSearch").value="";
  $("librarySave").disabled=!canSaveDesign();
  $("librarySave").textContent=issue&&canSaveDesign()?"保存当前草稿":"保存当前豆卡";
  drawer.showModal();
  $("cardScroll").scrollTop=0;
  refreshLibrary();
};
drawer.onclose=()=>{
  if(drawer.open)return;
  ++libraryRead;savedCards=[];
  $("cardList").replaceChildren();
};
$("cardSearch").oninput=()=>{displayCards();$("cardScroll").scrollTop=0};
$("libraryClose").onclick=()=>drawer.close();
drawer.onclick=e=>{if(e.target===drawer&&e.clientX<drawer.getBoundingClientRect().left)drawer.close()};
function openCardEditor(){
  if(cardBlocked())return;
  render();
  if(!canSaveDesign())return;
  $("cardEditorTitle").textContent=issue?"保存草稿":activeCard?"保存豆卡修改":"保存豆卡";
  $("cardName").value=activeCard?.name||readItem().bean.slice(0,80)||"未命名草稿";
  $("cardImage").parentElement.hidden=!raster||!!issue;
  if(!issue)$("cardImage").src=$("preview").toDataURL("image/png");
  $("cardSaveHint").textContent=activeCard?"更新会替换「"+activeCard.name+"」。想保留原卡，可另存新卡。":"豆卡和版式保存在此浏览器，打印份数和蓝牙设备不会保存。";
  $("cardSaveError").hidden=true;
  if(issue)$("cardSaveHint").textContent="草稿保留当前填写内容。"+issue+" 修改后才可打印。"+(activeCard?"更新会替换原卡，也可另存新卡。":"");
  $("cardSubmit").textContent=activeCard?"更新豆卡":"保存";
  $("cardSecondary").textContent=activeCard?"另存新卡":"取消";
  cardEditor.showModal();
}
$("saveCard").onclick=$("librarySave").onclick=openCardEditor;
$("cardEditorClose").onclick=()=>cardEditor.close();
$("cardSecondary").onclick=()=>activeCard?saveBeanCard(true):cardEditor.close();
$("cardForm").onsubmit=e=>{e.preventDefault();return saveBeanCard(false)};
cardEditor.oncancel=e=>{if(cardBusy)e.preventDefault()};
async function saveBeanCard(asNew){
  if(cardBlocked()||!cardEditor.open)return;
  const name=$("cardName").value.trim();
  const ref=asNew?null:activeCard;
  const error=$("cardSaveError");
  const controls=["cardEditorClose","cardName","cardSecondary","cardSubmit"];
  cardBusy=true;error.hidden=true;
  try{
    if(!name)throw Error("请填写豆卡名称。");
    for(const id of controls)$(id).disabled=true;
    const card=await cardStore(ref?"update":"add",ref,{
      ...captureDesign(),name,updated:Date.now(),revision:(ref?.revision||0)+1,draft:!!issue,preview:issue?"":$("cardImage").src
    });
    clearUndo();selectCard(card);
    cardEditor.close();
    if(drawer.open){
      $("cardSearch").value="";$("cardScroll").scrollTop=0;
      await refreshLibrary();
    }
  }catch(e){
    error.textContent=cardFailure(e);error.hidden=false;
  }finally{
    cardBusy=false;
    for(const id of controls)$(id).disabled=false;
  }
}
function askCard(title,text,action,danger=false){
  $("cardAskTitle").textContent=title;
  $("cardAskDetail").textContent=text;
  $("cardProceed").textContent=action;
  $("cardProceed").className=danger?"primary danger":"primary";
  return new Promise(resolve=>{
    cardAsk.returnValue="";
    $("cardKeep").onclick=()=>cardAsk.close();
    $("cardProceed").onclick=()=>cardAsk.close("ok");
    cardAsk.onclose=()=>resolve(cardAsk.returnValue==="ok");
    cardAsk.showModal();
  });
}
async function removeCard(ref){
  if(cardBlocked())return;
  if(!await askCard("删除这张豆卡？","将从本机移除「"+ref.name+"」。当前编辑内容会保留。","确认删除",true))return;
  if(cardBlocked()||!drawer.open)return;
  cardBusy=true;
  try{
    await cardStore("remove",ref);
    if(activeCard?.id===ref.id)detachCard(false);
    await refreshLibrary();
  }catch(e){libraryNotice(cardFailure(e),true)}
  finally{cardBusy=false}
}
async function loadCard(ref){
  if(cardBlocked())return;
  if(hasUnsavedCard()&&!await askCard("载入其他豆卡？","当前修改还没保存。载入「"+ref.name+"」会替换编辑内容。","放弃修改并载入"))return;
  if(cardBlocked()||!drawer.open)return;
  const token=libraryRead;
  cardBusy=true;
  try{
    const card=await cardStore("read",ref);
    // 旧卡缺少独立重量或庄园字段，保留原豆名和副标题。
    const v={weight:"",estate:"",...card.values},s=card.settings;
    if(!s||![...fieldKeys,"brandName","length"].every(k=>typeof v[k]==="string")||
       !["supvan","b1pro"].includes(s.profile)||!markModes.includes(s.mode)||![0,1,2].includes(s.layout)||
       !stockSize(s.stock)||!Number.isInteger(+v.length)||+v.length<30||+v.length>100)
      throw Error("无法读取这张豆卡，当前内容已保留。");
    let imageData=null;
    if(s.logo){
      if(!s.logo.startsWith("data:image/png;base64,"))throw Error("豆卡中的 Logo 格式无效。");
      const image=new Image();
      image.src=s.logo;await image.decode();
      imageData={...logoBitmap(image),name:"已保存的 Logo"};
    }
    const current=$("stock").value;
    let paper=s.profile==="b1pro"?s.stock:current;
    if(s.profile==="b1pro"&&current!==s.stock){
      paper=await chooseCardPaper(current,s.stock);
      if(!paper)return;
    }
    if(!drawer.open||token!==libraryRead||locked||pendingJob||loadingLogo)return;
    clearUndo();
    profiles[profile]=layout;
    if(profile!==s.profile){disconnect();$("fallback").hidden=true}
    clearLogo();
    for(const id of [...fieldKeys,"length","brandName"])$(id).value=v[id];
    $("copies").value="1";
    refreshWidgets();
    restoreDesign(s.profile==="b1pro"?s:{...s,stock:current},imageData);
    selectCard(card);
    if(s.profile==="b1pro"&&paper!==s.stock){setStock(paper);render()}
    drawer.close();
    message("已载入"+(card.draft?"草稿":"豆卡")+" · "+paperSize().name+" · 1 张"+(isB1()?"，请核对纸卷。":"。"),"ok");
    if(!$("paperStatus").hidden)$("feedback").hidden=true;
  }catch(e){
    libraryNotice(cardFailure(e),true);$("cardScroll").scrollTop=0;
  }finally{cardBusy=false}
}
