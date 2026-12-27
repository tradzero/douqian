// 宽沿打印头，高沿走纸方向。尺寸字符串同时用于偏好、豆卡和导出的设计。
const DEFAULT_STOCK="40x30";
function stockSize(value){
  if(typeof value!=="string"||!/^\d{2}x[1-9]\d{0,2}$/.test(value))return null;
  const [mm,tall]=value.split("x").map(Number);
  if(mm<20||mm>50||tall<8||tall>350)return null;
  return {mm,tall,w:Math.min(576,Math.round(mm*300/25.4)),h:Math.round(tall*300/25.4),name:mm+" × "+tall+" mm"};
}
function setStock(value){
  const paper=stockSize(value);
  if(!paper)throw Error("标签纸尺寸异常");
  const select=$("stock");
  select.value=value;
  if(select.value!==value){
    const extra=$("otherStock");
    extra.textContent=paper.name;
    extra.value=value;
    extra.hidden=false;
    select.value=value;
  }
}
function paperSize(){
  if(!isB1()){
    const mm=+$("length").value;
    return {mm,tall:12,w:mm*8,h:64,name:mm+" × 12 mm"};
  }
  const paper=stockSize($("stock").value);
  if(!paper)throw Error("标签纸尺寸异常");
  return paper;
}
// 点阵字高低于 min 时阻止打印，低于 warn 时提醒。预览、导入和抬头回退共用标准。
const typeHeights={supvan:{min:8,warn:12},b1pro:{min:12,warn:17}};
function labelPaint(canvas,item,style){
  if(!isB1())return paint(canvas,item,style);
  return paintCard(canvas,item,style,item.headings!==false);
}
function paintCard(canvas,item,style,detailed){
  const {w,h}=paperSize();
  canvas.width=w;canvas.height=h;
  const g=canvas.getContext("2d",{willReadFrequently:true});
  g.fillStyle="#fff";g.fillRect(0,0,w,h);
  const portrait=h>w;
  const pad=portrait?34:22,width=w-2*pad;
  const countryPrefix=!item.useTitle&&item.country&&item.bean.startsWith(item.country+" ");
  const splitCountry=(style===1||!!item.estate)&&countryPrefix;
  const title=splitCountry?item.bean.slice(item.country.length+1):item.bean;
  const date=dateText(item);
  const notes=item.notes;
  const reverse=style===2,frame=item.frame!==false;
  let section="",problemField="",minHeight=Infinity,overflow=false,logoBox=null,brandLines=[],titleLines=[],methodLines=[];
  function font(px,weight){g.font=weight+" "+px+"px "+labelFont}
  // 以字形实际着墨区域而非字距框为准，把每一行放在同一条中轴线上。
  function fit(text,bw,bh,maxSize,weight,wrap){
    if(!text||text.length>512||bw<8||bh<8){overflow=true;problemField=section;return null}
    const variants=[[text]];
    if(bh>=32){
      font(28,weight);
      if(g.measureText(text).width*maxSize/28>bw)variants.push(wrap?wrap():breakText(g,text,2));
    }
    let best;
    for(const parts of variants){
      if(parts.length>1&&best?.size>=maxSize*.82)continue;
      const gap=parts.length===2?Math.max(4,Math.round(bh*.085)):0;
      const lane=(bh-gap)/parts.length;
      const initial=Math.floor(Math.min(lane*1.12,maxSize));
      font(initial,weight);
      const metrics=parts.map(s=>g.measureText(s));
      const base=Math.max(...metrics.map(m=>m.width));
      let size=base>bw?Math.min(initial,Math.ceil(initial*bw/base)+3):initial;
      for(;size>=8;size--){
        if(size!==initial)font(size,weight);
        const box=parts.map((v,i)=>({v,...textBounds(size===initial?metrics[i]:g.measureText(v),size)}));
        if(box.every(b=>b.tw>0&&b.tw<=bw-2&&b.th<=lane&&b.th>0)){
          if(!best||size>best.size*1.12)best={size,parts,gap,box,weight,tw:Math.max(...box.map(b=>b.tw)),th:box.reduce((n,b)=>n+b.th,0)+gap};
          break;
        }
      }
    }
    if(!best){overflow=true;problemField=section}
    return best;
  }
  function trackHeight(height){
    if(!overflow&&height<minHeight)problemField=section;
    minHeight=Math.min(minHeight,height);
  }
  function draw(block,y,invert=false){
    if(!block)return [];
    font(block.size,block.weight);
    g.fillStyle=invert?"#fff":"#000";
    let top=y-block.th/2;
    for(const b of block.box){
      trackHeight(b.th);
      g.fillText(b.v,Math.round(w/2-b.tw/2+b.left),Math.round(top+b.asc));
      top+=b.th+block.gap;
    }
    return block.parts;
  }
  const mark=!!(item.logo||item.brand||item.icon);
  // 一个字段由轻一些的抬头和正文组成。每一行单独试排，不让长备注压小其他行。
  const cell=(label,value)=>value?{label:detailed&&label?label+"：":"",value}:null;
  const gap=portrait?38:28;
  function group(cells,size,weight,ratio){
    const runs=[];
    let total=0;
    function add(text,px,bold,margin){
      font(px,bold);
      const {tw,left,asc,th}=textBounds(g.measureText(text),px);
      total+=margin;
      runs.push({text,size:px,weight:bold,x:total+left,asc,th});
      total+=tw;
    }
    for(const {label,value} of cells){
      const margin=runs.length?gap:0;
      // 安卓中文字体的「重量」在 19 px 时实际只有 16 点高，短抬头尽量留足 20 px。
      if(label)add(label,Math.min(size,Math.max(20,Math.round(size*ratio))),500,margin);
      add(value,size,weight,label?Math.round(size*.12):margin);
    }
    return {runs,total,height:Math.max(...runs.map(r=>r.th))};
  }
  function inline(cells,bw,bh,limit,weight,ratio){
    let size=Math.floor(Math.min(limit,bh*1.12));
    while(size>=12){
      const line=group(cells,size,weight,ratio);
      if(line.total<=bw-2&&line.height<=bh&&line.runs.every(r=>r.th>0))return line;
      size=Math.min(size-1,Math.ceil(size*bw/line.total)+1);
    }
    return null;
  }
  function output(line,mid){
    g.fillStyle="#000";
    for(const r of line.runs){
      trackHeight(r.th);
      font(r.size,r.weight);
      g.fillText(r.text,Math.round((w-line.total)/2+r.x),Math.round(mid-r.th/2+r.asc));
    }
  }
  const sections=[];
  const add=(key,normal,tall,cells=[],name="")=>sections.push({key,units:portrait?tall:normal,cells,name});
  const values=cells=>cells.map(c=>c.label+c.value).join("　");
  const fits=(cells,px)=>group(cells,px,600,.8).total<=width-6;
  const detailSize=portrait?37:26,footSize=portrait?24:20;
  const detailRows=[];
  function detail(name,...inputs){
    const cells=inputs.filter(Boolean);
    if(!cells.length)return;
    if(cells.length>1&&!fits(cells,portrait?27:21)){
      for(const entry of cells)detail(name,entry);
      return;
    }
    const wrap=cells.length===1&&!fits(cells,portrait?28:20);
    detailRows.push({cells,name,wrap});
  }
  if(mark){
    font(34,700);
    const long=item.brand&&g.measureText(item.brand).width>width*1.35;
    add("mark",long?68:52,long?125:103);
    if(item.brand||item.logo)add("rule",12,18);
  }
  if(item.estate){
    const location=[cell("",splitCountry||item.useTitle?item.country:""),
      cell(/庄园|农场|\b(?:farm|estate)\b/i.test(item.estate)?"":"庄园",item.estate)].filter(Boolean);
    if(style===1)detail("庄园",...location);
    else{
      const wrap=!fits(location,portrait?28:21);
      add("estate",wrap?62:37,wrap?109:68,location,"庄园");
    }
  }else if(splitCountry||item.useTitle)detail("国家",cell("国家",item.country));
  add("title",reverse?81:77,148);
  if(item.useTitle&&!mark&&(notes||item.process||item.roast||item.details.variety||item.details.altitude||detailRows.length))
    add("rule",12,18);
  if(notes){
    const flavor=[cell("风味",notes)];
    // 空间不足时先收去间隔号两侧的空格，始终保留风味之间的「·」。
    if(!fits(flavor,detailSize))flavor[0].value=notes.replace(/\s*·\s*/g,"·");
    const single=fits(flavor,portrait?34:25);
    add("notes",single?50:74,single?98:135,flavor);
  }
  const {variety,altitude,remark,weight}=item.details;
  detail("品种或海拔",cell("品种",variety),cell("海拔",altitude));
  detail("处理法或烘焙程度",cell("处理法",item.process),cell("烘焙程度",item.roast));
  if(detailRows.length){
    add("gap",10,22);
    for(const {cells,name,wrap} of detailRows)add("detail",wrap?62:40,wrap?110:68,cells,name);
  }
  // 日期优先保留完整前缀。短备注与重量同排，长备注另起一行。
  const stamp=cell("",date),memo=cell("备注",remark),mass=cell("重量",weight);
  const footer=[stamp,memo,mass].filter(Boolean);
  if(footer.length){
    add(stamp?"rule":"gap",19,34);
    const foot=cells=>{
      if(!cells.length)return;
      const wrap=!fits(cells,18);
      add("foot",wrap?54:32,wrap?91:58,cells,cells.includes(memo)?"备注或重量":"烘焙日期或重量");
    };
    if(footer.length===1||fits(footer,portrait?25:19))foot(footer);
    else{
      const pair=[stamp,mass].filter(Boolean);
      if(pair.length===2&&!fits(pair,18)){foot([stamp]);foot([mass])}
      else foot(pair);
      if(memo)foot([memo]);
    }
  }
  const natural=sections.reduce((n,row)=>n+row.units,0);
  // 短纸优先从外侧留白给横线腾空间，保留可读字高。
  const margin=portrait?62:h<300?22:32;
  const factor=Math.min(1.45,(h-margin)/natural);
  let top=(h-natural*factor)/2;
  for(const {key,units,cells,name} of sections){
    section=name||{mark:"品牌",title:"标题",notes:"风味"}[key];
    const lane=units*factor,mid=top+lane/2;
    if(key==="rule"){
      g.fillStyle="#000";
      g.fillRect(pad,Math.round(mid)-1,width,2);
    }else if(key==="mark"){
      const space=lane*.84;
      if(item.icon){
        g.fillStyle="#000";drawBean(g,w/2,mid,Math.min(space,portrait?82:49));
      }else if(item.logo){
        const l=item.logo,ratio=Math.min((width-10)/l.width,space/l.height);
        const lw=Math.max(1,Math.floor(l.width*ratio)),lh=Math.max(1,Math.floor(l.height*ratio));
        const x=Math.round((w-lw)/2),y=Math.round(mid-lh/2);
        logoBox={x,y,w:lw,h:lh};
        g.drawImage(l.source,l.left,l.top,l.width,l.height,x,y,lw,lh);
      }else{
        const inset=frame?Math.min(portrait?11:7,Math.floor(space*.18)):1;
        const badge=fit(item.brand,width-(frame?34:6),space-inset*2,portrait?49:30,700);
        if(badge&&frame){
          const bw=Math.ceil(badge.tw+(portrait?46:30)),bh=Math.ceil(badge.th+2*inset);
          const left=Math.round((w-bw)/2),y=Math.round(mid-bh/2),t=portrait?3:2;
          g.fillStyle="#000";g.fillRect(left,y,bw,bh);
          g.fillStyle="#fff";g.fillRect(left+t,y+t,bw-2*t,bh-2*t);
        }
        brandLines=draw(badge,mid);
      }
    }else if(key==="title"){
      const max=portrait?102:style===1?76:68;
      const bw=width-(reverse?26:6),bh=lane*(reverse ? .72 : .81);
      if(reverse){
        const bar=Math.floor(lane*.94);
        g.fillStyle="#000";g.fillRect(pad,Math.round(mid-bar/2),width,bar);
      }
      // 国家和豆名共用标题时整行测量和绘制，保持同一字号、字重和基线。
      titleLines=draw(fit(title,bw,bh,max,800),mid,reverse);
    }else if(cells.length){
      const flavor=key==="notes",foot=key==="foot";
      const limit=flavor?(portrait?51:34):foot?footSize:detailSize;
      const bold=flavor?700:foot?500:600;
      const bh=lane*(flavor ? .76 : .79);
      const line=inline(cells,width-4,bh,limit,bold,flavor ? .67 : .8);
      if(line&&(!flavor&&lane<limit*2||line.runs.at(-1).size>=limit*.71)){
        output(line,mid);
      }else{
        const text=values(cells);
        const wrap=flavor&&text.includes("·")?()=>wrapFlavors(g,text):
          key==="estate"&&cells.length===2&&cells.every(c=>fits([c],18))?()=>cells.map(c=>c.label+c.value):null;
        const lines=draw(fit(text,width-4,bh,limit,bold,wrap),mid);
        if(name==="处理法或烘焙程度"&&cells[0].value===item.process)methodLines=lines;
      }
    }
    top+=lane;
  }
  // 抬头挤小了正文时重排一次，只把最终版转为黑白点阵。
  if(detailed&&(overflow||!(minHeight>=typeHeights.b1pro.min)))return paintCard(canvas,item,style,false);
  const {img,logoBlank}=rasterize(g,logoBox);
  return {img,minHeight,overflow,problemField,logoBlank,brandLines,titleLines,methodLines};
}
