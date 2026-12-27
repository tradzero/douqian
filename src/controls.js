// 日历使用本地日期。原文没有年份时仅推断日历的位置，标签保留月日。
const twoDigits=x=>String(x).padStart(2,"0");
function nativeDate(s){
  if(!checkBeanDate(s))return "";
  const m=s.match(/^(?:(\d{4})[.\/年-])?(\d{1,2})[.\/月-](\d{1,2})日?$/);
  if(!m)return "";
  const now=new Date(),month=+m[2],day=+m[3];
  let year=m[1]?+m[1]:now.getFullYear();
  if(!m[1]){
    if(month*100+day>(now.getMonth()+1)*100+now.getDate())year--;
    while(new Date(year,month,0).getDate()<day)year--;
  }
  return [String(year).padStart(4,"0"),twoDigits(month),twoDigits(day)].join("-");
}
function showDateHint(){
  const text=$("roasted").value;
  const unknown=text==="未知";
  $("unknownDate").checked=unknown;
  $("dateHint").textContent=unknown?"烘焙日期：未知":text?"标签显示 "+text:"不打印日期";
  $("clearDate").disabled=!text;
  $("withYear").disabled=!text||unknown;
}
function updateDate(){
  const iso=$("calendar").value;
  $("roasted").value=!iso?"":$("withYear").checked?iso:iso.slice(5).replace("-","/");
  showDateHint();render();
}
$("today").onclick=()=>{
  const now=new Date();
  $("calendar").value=now.getFullYear()+"-"+twoDigits(now.getMonth()+1)+"-"+twoDigits(now.getDate());
  updateDate();
};
$("clearDate").onclick=()=>{$("calendar").value="";$("withYear").checked=false;updateDate()};
$("unknownDate").oninput=()=>{
  $("calendar").value="";
  $("withYear").checked=false;
  $("roasted").value=$("unknownDate").checked?"未知":"";
  showDateHint();render();
};
$("calendar").oninput=updateDate;
$("withYear").oninput=updateDate;

const flavorPalette=[
  ["鲜果","#c96c66","李子 草莓 蓝莓 树莓 樱桃 葡萄 苹果 水蜜桃"],
  ["柑橘","#de9e3d","柑橘 橙子 柠檬 佛手柑 西柚 青柠"],
  ["热带","#b2ad42","菠萝 芒果 百香果 荔枝 香蕉 菠萝蜜"],
  ["花茶","#719970","茉莉花 白花 玫瑰 桂花 绿茶 红茶 乌龙茶"],
  ["甜感","#b58154","黄糖 蜂蜜 焦糖 黑糖 枫糖 香草 奶油"],
  ["坚果","#92684b","杏仁 榛果 核桃 花生 黑巧克力 可可"],
  ["酒香","#876889","红酒 朗姆酒 威士忌 葡萄干 发酵酒香"]
];
function splitNotes(raw){
  return [...new Set(raw.split(/[、,，;；·•\n]+/).map(s=>s.trim()).filter(Boolean))];
}
function readNotes(){
  return splitNotes($("notes").value+" · "+$("newNote").value);
}
function chipList(target,values,remove){
  target.replaceChildren();
  values.forEach((s,i)=>{
    const b=document.createElement("button");
    b.type="button";b.textContent=s;b.setAttribute("aria-label","移除风味 "+s);
    b.onclick=()=>remove(i);
    target.append(b);
  });
}
function showNotes(){
  const values=splitNotes($("notes").value);
  chipList($("noteChips"),values,i=>{
    const current=readNotes();
    current.splice(i,1);
    setNotes(current);
  });
  $("newNote").placeholder=values.length?"继续添加风味":"输入风味，回车添加";
}
function setNotes(values){
  $("notes").value=values.join(" · ");
  $("newNote").value="";
  showNotes();render();
}
function addNote(){
  if($("newNote").value.trim())setNotes(readNotes());
}
$("addNote").onclick=()=>{addNote();$("newNote").focus()};
$("newNote").onkeydown=e=>{
  if(e.isComposing||e.keyCode===229)return;
  if(["Enter",",","，","、",";","；"].includes(e.key)){
    e.preventDefault();addNote();
  }else if(e.key==="Backspace"&&!$("newNote").value){
    const notes=readNotes();
    if(notes.length){e.preventDefault();notes.pop();setNotes(notes)}
  }
};
let flavorDraft=[];
function toggleMulti(items,value){
  const keep=items.filter(v=>tagKey(v)!==tagKey(value));
  return keep.length===items.length?[...keep,value]:keep;
}
function includeFlavorInput(){
  const seen=new Set(flavorDraft.map(tagKey));
  for(const value of splitNotes(choice.value)){
    if(!seen.has(tagKey(value))){seen.add(tagKey(value));flavorDraft.push(value)}
  }
  choice.value="";
}
function toggleFlavor(value){
  flavorDraft=toggleMulti(flavorDraft,value);
  refreshPalette();
}
function refreshPalette(){
  tagNotice("");
  $("flavorCount").textContent="已选 "+flavorDraft.length+" 项";
  $("emptyFlavors").disabled=!flavorDraft.length;
  chipList($("draftChips"),flavorDraft,i=>{flavorDraft.splice(i,1);refreshPalette()});
  for(const row of $("flavorGroups").children)markChoices(row.children[1],flavorDraft);
  syncChoices();
}
function showFlavorGroups(saved){
  const groups=$("flavorGroups");
  groups.replaceChildren();
  for(const [category,color,list] of flavorPalette){
    const row=document.createElement("div"),name=document.createElement("b"),buttons=document.createElement("div");
    row.className="flavorGroup";name.textContent=category;name.style.setProperty("--swatch",color);buttons.className="choices";
    for(const value of list.split(" ")){
      if(!saved.has(tagKey(value)))buttons.append(choiceButton(value,()=>toggleFlavor(value)));
    }
    if(buttons.children.length){row.append(name,buttons);groups.append(row)}
  }
  refreshPalette();
}
$("pickNotes").onclick=()=>{
  if(locked||pendingJob||$("flavors").open)return;
  picking="notes";
  $("flavorEditor").append($("tagEditor"));
  choice.placeholder="如 白桃、桂花、蜜瓜";
  choice.setAttribute("aria-label","输入自定义风味");
  choice.value=$("newNote").value;
  flavorDraft=splitNotes($("notes").value);
  showChoices();
  $("flavors").showModal();$("flavors").scrollTop=0;
};
$("emptyFlavors").onclick=()=>{flavorDraft=[];refreshPalette()};
$("flavorBack").onclick=$("closeFlavors").onclick=()=>$("flavors").close();
$("flavorDone").onclick=()=>{includeFlavorInput();$("flavors").close();setNotes(flavorDraft)};
function refreshWidgets(){
  const value=$("roasted").value;
  $("withYear").checked=/^\d{4}[.\/年-]/.test(value);
  $("calendar").value=nativeDate(value);
  showDateHint();
  $("newNote").value="";
  showNotes();
}
refreshWidgets();

// 输入框随时可手填。弹窗内的改动在选择单项或确认后才写入表单。
const pickLists={
  weight:["重量","10g 15g 18g 20g 25g 30g 50g 100g 125g 150g 200g 227g 250g 454g 500g 1kg"],
  country:["国家","埃塞俄比亚 肯尼亚 巴拿马 哥伦比亚 巴西 哥斯达黎加 危地马拉 中国 印度尼西亚 洪都拉斯 萨尔瓦多 秘鲁 卢旺达 布隆迪 坦桑尼亚 也门 玻利维亚 墨西哥"],
  variety:["品种","SL28 SL34 瑰夏 铁皮卡 波旁 卡杜拉 卡杜艾 原生种 74110 74112 74158 帕卡马拉 爪哇 粉红波旁 卡斯蒂略 卡蒂姆 Ruiru11 Batian"],
  process:["处理法","水洗 日晒 蜜处理 厌氧水洗 厌氧日晒 湿刨 半水洗 双重厌氧 发酵水洗 红蜜 黄蜜 黑蜜 白蜜 酒桶发酵 二氧化碳浸渍红酒日晒 氮气浸渍厌氧日晒后水洗干燥"],
  brandName:["品牌",""],
  estate:["庄园",""],
  roast:["烘焙程度","极浅烘 浅烘 中浅烘 中烘 中深烘 深烘 极深烘"]
};
const picker=$("picker"),choice=$("customChoice"),options=$("presets");
let picking="";
function tagKey(s){return s.trim().normalize("NFKC").toLowerCase()}
function fieldValues(key,raw){
  return key==="variety"?splitVariety(raw):[raw.trim()].filter(Boolean);
}
function toggleChoice(key,raw,value){
  return key==="variety"?toggleMulti(splitVariety(raw),value).join("/"):value;
}
function markChoices(container,selected){
  const keys=new Set(selected.map(tagKey));
  for(const node of container.children){
    const b=container===$("savedTags")?node.children[0]:node;
    b.setAttribute("aria-pressed",String(keys.has(tagKey(b.textContent))));
  }
}
function syncTagStrips(){
  for(const key of tagFields){
    const strip=$(key+"Tags");
    strip.hidden=!strip.children.length||(key==="brandName"&&$("brandField").hidden);
    if(!strip.hidden)markChoices(strip,key==="notes"?readNotes():fieldValues(key,$(key).value));
  }
}
function tagStorage(key){return "beanpress:tags:"+key+":"+beanScope()}
function readTags(key){
  const tags=JSON.parse(localStorage.getItem(tagStorage(key))||"[]");
  if(!Array.isArray(tags)||!tags.every(v=>typeof v==="string"&&v.trim()))throw Error("标签格式异常");
  return tags;
}
function tagNotice(text,error=false){
  $("tagNotice").hidden=!text;
  $("tagNotice").textContent=text;
  $("tagNotice").dataset.error=String(error);
}
function choiceButton(value,action){
  const b=document.createElement("button");
  b.type="button";b.textContent=value;b.title=value;b.onclick=action;
  return b;
}
function showStrip(key,tags){
  const strip=$(key+"Tags");
  strip.replaceChildren();
  for(const value of tags)strip.append(choiceButton(value,()=>{
    if(locked||pendingJob)return;
    if(key==="notes"){setNotes(toggleMulti(readNotes(),value));return}
    const next=toggleChoice(key,$(key).value,value);
    if($(key).maxLength>0&&next.length>$(key).maxLength){openPicker(key);choice.value=next;syncChoices();return}
    $(key).value=next;render();
  }));
}
function refreshTags(){
  for(const key of tagFields){
    try{showStrip(key,readTags(key))}catch{showStrip(key,[])}
  }
  syncTagStrips();
}
window.addEventListener("DOMContentLoaded",refreshTags);
window.addEventListener("storage",e=>{
  if(e.key&&!e.key.startsWith("beanpress:tags:"))return;
  refreshTags();
  if(picker.open||$("flavors").open)showChoices();
});
function syncChoices(){
  if(picking==="notes"){
    const typed=!!choice.value.trim();
    $("saveTagText").textContent=typed||!flavorDraft.length?"存为标签":"保存已选";
    $("saveTag").disabled=typed?!splitNotes(choice.value).length:!flavorDraft.length;
    markChoices($("savedTags"),flavorDraft);
    return;
  }
  $("saveTagText").textContent="存为标签";
  const values=fieldValues(picking,choice.value);
  markChoices(options,values);
  markChoices($("savedTags"),values);
  $("pickerClear").disabled=!choice.value;
  const max=$(picking).maxLength;
  const invalidWeight=picking==="weight"&&values.length&&!formatWeight(choice.value);
  $("pickerDone").disabled=!!invalidWeight||max>0&&values.join("/").length>max;
  $("saveTag").disabled=!values.length||$("pickerDone").disabled;
  $("pickerHelp").textContent=invalidWeight?"请输入正数，如 20、12.5g 或 1kg。":
    $("pickerDone").disabled?"超过 "+max+" 个字符，请精简后再完成。":
    picking==="weight"?"点选即填入。纯数字按克计算，清空后不打印重量。":
    picking==="variety"?"可多选。用 / 分隔多个品种，保存时会拆成独立标签。":
    picking==="roast"?"点选即填入。也可以直接输入，再点「完成」。":"点选即填入。常用内容可存为标签，下次直接点选。";
}
function applyChoice(){
  if(!picker.open||locked||pendingJob||$("pickerDone").disabled)return;
  $(picking).value=fieldValues(picking,choice.value).join("/");
  picker.close();render();
}
function pickValue(value){
  choice.value=toggleChoice(picking,choice.value,value);
  tagNotice("");syncChoices();
  if(picking!=="variety")applyChoice();
}
function showChoices(){
  const canSave=tagFields.includes(picking);
  $("saveTag").hidden=!canSave;
  let tags=[],failed=false;
  if(canSave){
    try{tags=readTags(picking)}
    catch{failed=true}
  }
  $("tagSection").hidden=!tags.length;
  const saved=$("savedTags");
  saved.replaceChildren();
  for(const value of tags){
    const group=document.createElement("div");
    group.className="savedTag";
    const select=choiceButton(value,()=>picking==="notes"?toggleFlavor(value):pickValue(value));
    const remove=choiceButton("×",()=>changeTags(value));
    remove.className="deleteTag";
    remove.title="删除标签 "+value;
    remove.setAttribute("aria-label",remove.title);
    group.append(select,remove);
    saved.append(group);
  }
  const existing=new Set(tags.map(tagKey));
  if(picking==="notes")showFlavorGroups(existing);
  else{
    options.replaceChildren();
    for(const value of pickLists[picking][1].split(" ")){
      if(value&&!existing.has(tagKey(value)))options.append(choiceButton(value,()=>pickValue(value)));
    }
    options.hidden=!options.children.length;
    syncChoices();
  }
  if(failed)tagNotice("无法读取本机标签。仍可手动输入并点「完成」。",true);
}
async function changeTags(remove){
  const key=picking,flavor=key==="notes",dialog=flavor?$("flavors"):picker;
  if(!dialog.open||!tagFields.includes(key)||locked||pendingJob)return;
  if(remove&&!await askCard("删除常用标签？","从「我的标签」删除「"+remove+"」。当前选择和已保存的豆卡不受影响。","确认删除",true))return;
  if(!dialog.open||key!==picking||locked||pendingJob)return;
  let next;
  const add=[];
  try{
    const tags=readTags(key),seen=new Set(tags.map(tagKey));
    if(!remove){
      if($("saveTag").disabled)return;
      const values=flavor?(choice.value.trim()?splitNotes(choice.value):flavorDraft):fieldValues(key,choice.value);
      for(const value of values){
        if(!seen.has(tagKey(value))){seen.add(tagKey(value));add.push(value)}
      }
    }
    next=remove?tags.filter(v=>v!==remove):[...add,...tags];
    if(remove||add.length)localStorage.setItem(tagStorage(key),JSON.stringify(next));
  }catch{tagNotice("未能保存更改，请检查浏览器的本地存储权限和剩余空间。",true);return}
  if(flavor&&!remove)includeFlavorInput();
  showStrip(key,next);syncTagStrips();showChoices();
  tagNotice(remove?"已删除常用标签。":add.length?"已保存 "+add.length+" 个标签。"+(flavor?"放弃本次选择也会保留收藏。":"点「完成」填入豆卡。"):"已在我的标签中。");
}
function openPicker(key){
  if(locked||pendingJob||picker.open)return;
  picking=key;
  $("pickerEditor").append($("tagEditor"));
  $("pickerTitle").textContent="选择"+pickLists[key][0];
  choice.placeholder="输入"+pickLists[key][0];
  choice.setAttribute("aria-label","自定义"+pickLists[key][0]);
  choice.value=$(key).value;
  tagNotice("");showChoices();picker.showModal();picker.scrollTop=0;
}
for(const key of Object.keys(pickLists))$(key+"Pick").onclick=()=>openPicker(key);
$("saveTag").onclick=()=>changeTags();
choice.oninput=()=>{tagNotice("");syncChoices()};
choice.onkeydown=e=>{
  if(e.isComposing||e.keyCode===229||e.key!=="Enter")return;
  e.preventDefault();
  if(picking==="notes"){includeFlavorInput();refreshPalette()}
  else applyChoice();
};
$("pickerClear").onclick=()=>{choice.value="";tagNotice("");syncChoices()};
$("pickerDone").onclick=applyChoice;
$("pickerClose").onclick=$("pickerCancel").onclick=()=>picker.close();
