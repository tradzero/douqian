// 只处理用户主动粘贴的文本。原文、预览和标签都在本地。
const sheetFields=[
 ["brand","品牌","品牌名|烘焙商|厂牌|brand|roaster"],
 ["name","豆名","咖啡豆|咖啡豆名称|咖啡豆名|名称|咖啡名称|品名|bean|name"],
 ["country","国家","产地|产国|原产国|产区|产地国家|country|origin"],
 ["process","处理方式","处理法|处理|工艺|process|processing"],
 ["roast","烘焙程度","烘焙度|焙度|烘焙深度|roast|roast level"],
 ["roasted","烘焙日期","烘焙日|烘焙于|烘焙与|烘焙时间|日期|烘焙|roast date|roasted on|roasted|date"],
 ["variety","品种","豆种|树种|豆子品种|variety|varieties|cultivar"],
 ["altitude","海拔","海拔高度|高度|altitude|elevation"],
 ["notes","风味","风味描述|风味备注|风味笔记|风味特点|风味标签|口感|风味调性|notes|tasting notes|flavo[u]?rs?"],
 ["weight","重量","净重|净含量|克重|weight|net weight"],
 ["origin","备注","补充副标题|说明|remark|remarks"],
 ["estate","庄园","庄园名|农场|estate|farm"]
].map(([key,label,alias])=>({key,label,match:new RegExp("^(?:"+label+"|"+alias+")$","i")}));
function sheetRows(raw){
  let text=raw.replace(/^\uFEFF/,"").replace(/\r\n?|\u2028|\u2029/g,"\n").trim();
  if(!text.includes("\n")&&text.includes("\\n"))text=text.replace(/\\n/g,"\n");
  if(!text.includes("\n")&&text.includes("\t"))text=text.replace(/\t/g,"\n");
  if(!text.includes("\n")&&text.split("\\").length>=9){
    const parts=text.replace(/\\+$/,"").split("\\");
    text=[...parts.slice(0,6),parts.slice(6,-2).join("/"),...parts.slice(-2)].join("\n");
  }
  const rows=text.split("\n").map(s=>s.trim().replace(/\\+$/,"").replace(/^[-*•]\s+/,"").trim());
  const prefix=/^(\d{1,2})[、.)]\s+/;
  const used=rows.filter(Boolean);
  if(used.length>=2&&used.every((s,i)=>Number(s.match(prefix)?.[1])===i+1)){
    for(let i=0;i<rows.length;i++)rows[i]=rows[i].replace(prefix,"").trim();
  }
  if(rows.length>9&&rows.length<=sheetFields.length&&(!rows[9]||rows[9]==="-"||formatWeight(rows[9])))return rows;
  return rows.length>9&&used.length===9?rows.filter(Boolean):rows;
}
function checkBeanDate(value){
  const m=value.match(/^(?:(\d{4})[.\/年-])?(\d{1,2})[.\/月-](\d{1,2})日?$/);
  if(!m||m[1]&&+m[1]<1000)return false;
  const month=+m[2],day=+m[3];
  return month>=1&&month<=12&&day>=1&&day<=new Date(+(m[1]||2000),month,0).getDate();
}
function parseBeanSheet(raw){
  const fail=error=>({error});
  if(!raw.trim())return fail("");
  if(raw.length>5000)return fail("内容太长。请一次粘贴一款豆子。");
  const rows=sheetRows(raw);
  const parts=rows.map(line=>{
    const pair=line.match(/^([^:：]{1,24})[:：]\s*(.*)$/);
    if(!pair)return {value:line};
    const field=sheetFields.find(f=>f.match.test(pair[1].trim()));
    return field?{key:field.key,value:pair[2].trim()}:{value:line};
  });
  const nonempty=parts.filter(p=>p.key||p.value);
  const labeled=nonempty.length>0&&nonempty.every(p=>p.key);
  const data=Object.fromEntries(sheetFields.map(f=>[f.key,""]));
  const seen=new Set();
  if(!labeled&&(parts.length<9||parts.length>sheetFields.length)){
    return fail("读到 "+parts.length+" 行。请按顺序填 9 行，末尾可加重量、备注和庄园，缺项用「-」占位。带字段名时每行都要写明字段。");
  }
  for(const [i,p] of (labeled?nonempty:parts).entries()){
    const key=p.key||sheetFields[i].key;
    if(!labeled&&key!==sheetFields[i].key)return fail("第 "+(i+1)+" 行与预期字段不符。请核对顺序，或为每行加上字段名。");
    if(seen.has(key))return fail("「"+sheetFields.find(f=>f.key===key).label+"」出现了两次，请合并为一行。");
    seen.add(key);
    data[key]=/^(?:[-—–]+|无|暂无|未提供|n\/a)$/i.test(p.value)?"":p.value;
  }
  // 旧豆单可能只用「庄园」作豆名。
  if(!seen.has("name")&&data.estate){data.name=data.estate;data.estate=""}
  if(!data.name)return fail("缺少豆名，请检查原文。");
  const rawData={...data};
  const pair=!data.estate&&estateName(data.name,data.country);
  if(pair){data.name=pair.bean;data.estate=pair.estate}
  const d=data.roasted.replace(/^烘焙(?:日期|日|于|与|时间)?\s*[:：]?\s*/,"").trim();
  const unknown=/^(?:[?？]+|未知|不详|日期未知|未知日期|unknown)$/i.test(d);
  if(d&&!unknown&&!checkBeanDate(d))return fail("烘焙日期无效。可用 12/16、2026-12-16 或「未知」，不打印日期请填「-」。");
  data.roasted=unknown?"未知":d;
  data.variety=splitVariety(data.variety).join("/");
  data.notes=splitNotes(data.notes).join(" · ");
  if(data.altitude){
    data.altitude=formatAltitude(data.altitude);
    if(!data.altitude)return fail("未能识别海拔，请核对行序或填写 1650M、>1500、1600–1800 m 等格式。");
  }
  if(data.weight){
    data.weight=formatWeight(data.weight);
    if(!data.weight)return fail("重量请填正数，如 20、12.5g 或 1kg。缺项用「-」占位。");
  }
  const {brand,name,country,process,roast,roasted,variety,altitude,notes,weight,origin,estate}=data;
  const fields={bean:name,country,estate,variety,altitude:altitude.replace(/ m$/,""),origin,weight,process,roast,roasted,notes,brand,icon:!brand,branded:!!brand,useTitle:false,logo:null};
  const normalized=sheetFields.filter(({key})=>data[key]!==rawData[key]).map(({label})=>label);
  return {data,labeled,fields,item:composeFields(fields),normalized};
}

const pasteDialog=$("pasteDialog");
function updatePaste(){
  const result=parseBeanSheet($("pasteText").value);
  const list=$("pasteResult");
  list.replaceChildren();
  for(const {label,key} of sheetFields){
    const term=document.createElement("dt"),desc=document.createElement("dd");
    term.textContent=label;desc.textContent=result.data?.[key]||"—";
    list.append(term,desc);
  }
  const tip=$("pasteNotice");
  tip.className=result.error?"error":"";
  $("pasteApply").disabled=true;
  $("pasteSample").hidden=true;
  $("pasteCount").textContent="";
  if(!result.item){
    tip.textContent=result.error||"手机上可长按输入框粘贴，电脑上也可直接在编辑页粘贴。";
    return null;
  }
  const item=result.item;
  const count=Object.values(result.data).filter(Boolean).length;
  $("pasteCount").textContent=count+" / "+sheetFields.length+" 项";
  const names={bean:"豆名",country:"国家",estate:"庄园",variety:"品种",altitude:"海拔",roast:"烘焙程度",roasted:"烘焙日期",notes:"风味",origin:"备注",weight:"重量"};
  for(const k of fieldKeys){
    const max=$(k).maxLength;
    if(max>0&&result.fields[k].length>max){
      tip.className="error";tip.textContent=(names[k]||"处理方式")+"超出输入框长度，请精简后重试。";return null;
    }
  }
  const proof=labelPaint($("pasteProof"),{...item,mm:+$("length").value,dateStyle:$("dateStyle").value,frame:$("frame").checked,headings:$("headings").checked},layout);
  $("pasteSample").hidden=proof.overflow;
  const overwrite="填入会替换本页的文字和标识"+(count<sheetFields.length?"，空缺字段将清空":"")+"，保留版式和长度。";
  const warn=proof.overflow||proof.minHeight<(isB1()?12:8)?"当前标签过密，填入后请调整尺寸或版式再打印。":proof.minHeight<(isB1()?17:12)?"部分文字偏小。":"";
  tip.textContent=warn+(result.normalized.length?"已整理"+result.normalized.join("、")+"格式。":"")+overwrite;
  if(warn)tip.className="error";
  $("pasteApply").disabled=locked||loadingLogo;
  return result.fields;
}
function openPaste(text=""){
  if(locked||loadingLogo||pendingJob||pasteDialog.open)return;
  $("pasteText").value=text;
  updatePaste();
  pasteDialog.showModal();
  $("pasteText").focus();
}
function applyPaste(){
  if(!pasteDialog.open||locked||loadingLogo||pendingJob)return;
  const item=updatePaste();
  if(!item)return;
  captureUndo("粘贴豆单");
  for(const k of fieldKeys)$(k).value=item[k];
  $("copies").value="1";
  refreshWidgets();
  clearLogo();
  $("brandName").value=item.brand;
  $("brandTitle").checked=false;
  markMode=item.brand?"brandMode":"icon";
  pasteDialog.close();
  render();
  detachCard(false);
  message("已填入「"+readItem().bean+"」。请核对标签，尚未发送打印任务。","ok");
}
$("pasteOpen").onclick=()=>openPaste();
$("pasteText").oninput=updatePaste;
$("useExample").onclick=()=>{
  $("pasteText").value=$("pasteText").placeholder;
  updatePaste();$("pasteText").focus();$("pasteText").select();
};
$("pasteApply").onclick=applyPaste;
$("pasteClose").onclick=$("pasteCancel").onclick=()=>pasteDialog.close();
pasteDialog.onkeydown=e=>{
  if((e.metaKey||e.ctrlKey)&&e.key==="Enter"){e.preventDefault();applyPaste()}
};
window.addEventListener("paste",e=>{
  if($("zoomDialog").open||$("paperDialog").open||$("stockDialog").open)return;
  if($("cardDrawer").open||$("cardEditor").open||$("cardAsk").open)return;
  if(locked||loadingLogo||pendingJob||pasteDialog.open||$("help").open||$("png").open||$("confirmPrint").open||$("flavors").open||$("picker").open||$("portable").open||$("diagnostics").open)return;
  const text=e.clipboardData?.getData("text/plain")||"";
  if(!text.trim()||text.length>5000||sheetRows(text).length<2)return;
  e.preventDefault();
  openPaste(text);
});
