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
function labelPaint(canvas,item,style){
  if(!isB1())return paint(canvas,item,style);
  // 优先按独立字段排版。极小纸张或密集内容才回退为合并行。
  if(item.headings!==false&&item.captions){
    const grid=paintCard(canvas,item,style,true);
    if(!grid.overflow&&grid.minHeight>=12)return grid;
  }
  return paintCard(canvas,item,style,false);
}
function paintCard(canvas,item,style,detailed){
  const {w,h}=paperSize();
  canvas.width=w;canvas.height=h;
  const g=canvas.getContext("2d",{willReadFrequently:true});
  g.fillStyle="#fff";g.fillRect(0,0,w,h);
  const portrait=h>w;
  const pad=portrait?34:22,width=w-2*pad;
  const splitCountry=style===1&&!item.useTitle&&item.country&&item.bean.startsWith(item.country+" ");
  const title=splitCountry?item.bean.slice(item.country.length+1):item.bean;
  const origin=[splitCountry?item.country:"",item.origin].filter(Boolean).join("  ·  ");
  const method=[item.process,item.roast].filter(Boolean).join("   /   ");
  const date=dateText(item);
  const notes=item.notes.replace(/\s*·\s*/g,"  ·  ");
  const cap=item.headings===false?null:item.captions;
  const fullOrigin=cap&&[splitCountry?cap.country:"",cap.origin].filter(Boolean).join("  ·  ");
  const fullMethod=cap&&[cap.process,cap.roast].filter(Boolean).join("   /   ");
  const reverse=style===2,frame=item.frame!==false;
  const face='-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
  let section="",problemField="",minHeight=Infinity,overflow=false,logoBlank=false,logoBox=null,brandLines=[],titleLines=[],methodLines=[];
  const rule=(x,y,len,n=2)=>{
    if(len<1)return;
    g.fillStyle="#000";g.fillRect(Math.round(x),Math.round(y-n/2),Math.round(len),n);
  };
  function wings(gap,y){
    const side=Math.floor((width-gap)/2);
    if(side>=24){rule(pad,y,side);rule(w-pad-side,y,side)}
  }
  function font(px,weight){g.font=weight+" "+px+"px "+face}
  // 以字形实际着墨区域而非字距框为准，把每一行放在同一条中轴线上。
  function fit(text,bw,bh,maxSize,weight,full,wrap=true){
    if(!text||text.length>512||bw<8||bh<8){overflow=true;problemField=section;return null}
    if(full&&full!==text&&full.length<=512){
      // 抬头只用现有行内的余量，不把正文挤到下一行。
      font(Math.ceil(Math.min(bh,maxSize)*.88),weight);
      const box=g.measureText(full);
      if(box.width<=bw-2&&box.actualBoundingBoxAscent+box.actualBoundingBoxDescent<=bh)text=full;
    }
    font(28,weight);
    const variants=[[text]];
    if(wrap&&g.measureText(text).width*maxSize/28>bw&&bh>=32)variants.push(breakText(g,text,2));
    let best;
    for(const parts of variants){
      if(parts.length>1&&best?.size>=maxSize*.82)continue;
      const gap=parts.length===2?Math.max(4,Math.round(bh*.085)):0;
      const lane=(bh-gap)/parts.length;
      let size=Math.floor(Math.min(lane*1.12,maxSize));
      font(size,weight);
      const base=Math.max(...parts.map(s=>g.measureText(s).width));
      if(base>bw)size=Math.min(size,Math.ceil(size*bw/base)+3);
      for(;size>=8;size--){
        font(size,weight);
        const box=parts.map(v=>{
          const m=g.measureText(v);
          return {v,...textBounds(m,size),asc:m.actualBoundingBoxAscent,
            th:m.actualBoundingBoxAscent+m.actualBoundingBoxDescent};
        });
        if(box.every(b=>b.tw>0&&b.tw<=bw-2&&b.th<=lane&&b.th>0)){
          if(!best||size>best.size*1.12)best={size,parts,gap,box,weight,tw:Math.max(...box.map(b=>b.tw)),th:box.reduce((n,b)=>n+b.th,0)+gap};
          break;
        }
      }
    }
    if(!best){overflow=true;problemField=section}
    return best;
  }
  function draw(block,y,invert=false,center=w/2){
    if(!block)return [];
    font(block.size,block.weight);
    g.fillStyle=invert?"#fff":"#000";
    let top=y-block.th/2;
    for(const b of block.box){
      if(!overflow&&b.th<minHeight)problemField=section;
      minHeight=Math.min(minHeight,b.th);
      g.fillText(b.v,Math.round(center-b.tw/2+b.left),Math.round(top+b.asc));
      top+=b.th+block.gap;
    }
    return block.parts;
  }
  const mark=!!(item.logo||item.brand||item.icon);
  const sections=[];
  const add=(key,value,normal,tall)=>{if(value)sections.push([key,portrait?tall:normal])};
  font(36,800);
  const longBrand=item.brand&&g.measureText(item.brand).width>width*1.28;
  font(32,600);
  const longMethod=method&&g.measureText(method).width>width*1.32;
  add("mark",mark,longBrand?76:62,118);
  add("title",true,detailed?72:reverse?84:81,detailed?153:190);
  const gutter=portrait?32:24,cellWidth=(width-gutter)/2;
  let detailSize=portrait?41:26;
  if(detailed){
    // 一对字段共用一行和字号。任一栏放不下时拆成通栏，不裁掉单位或抬头。
    const row=(name,...values)=>{
      const cells=values.filter(Boolean);
      const min=portrait?23:19;
      font(min,600);
      if(cells.length===2&&cells.every(text=>g.measureText(text).width<=cellWidth-3)){
        for(const text of cells)detailSize=Math.min(detailSize,Math.floor(min*(cellWidth-2)/g.measureText(text).width));
        sections.push(["detail",portrait?78:38,cells,name]);
      }else for(const text of cells){
        const wrap=g.measureText(text).width>width-10;
        sections.push(["detail",portrait?(wrap?118:78):(wrap?61:38),[text],name]);
      }
    };
    if(splitCountry||item.useTitle)row("国家",cap.country);
    row("品种或海拔",cap.variety,cap.altitude);
    row("处理法或烘焙程度",cap.process,cap.roast);
    row("备注或重量",cap.remark,cap.weight);
  }else{
    add("origin",origin,40,82);
    add("method",method,longMethod?65:44,97);
  }
  add("notes",notes,57,135);
  add("date",date,38,78);
  const natural=sections.reduce((n,row)=>n+row[1],0);
  const factor=Math.min(1.42,(h-(portrait?55:28))/natural);
  // 实际字形高度也会限制字号。先测量全部信息行，再用同一个字号落笔。
  const details=new Map();
  if(detailed){
    let previous;
    do{
      previous=detailSize;
      for(const [key,units,cells,name] of sections){
        if(key!=="detail")continue;
        section=name;
        const pair=cells.length===2;
        const blocks=cells.map(text=>fit(text,pair?cellWidth:width-8,
          units*factor*(pair ? .78 : .8),previous,600,null,!pair));
        details.set(cells,blocks);
        for(const block of blocks)if(block)detailSize=Math.min(detailSize,block.size);
      }
    }while(!overflow&&detailSize<previous);
  }
  let top=(h-natural*factor)/2;
  for(const [key,units,cells,name] of sections){
    section=name||{mark:"品牌",title:"标题",origin:"品种或产地",method:"处理法或烘焙程度",notes:"风味",date:"烘焙日期"}[key];
    const lane=units*factor,mid=top+lane/2;
    if(key==="mark"){
      const space=lane*.86;
      let boxWidth;
      if(item.icon){
        const size=Math.min(space,portrait?94:58);
        g.fillStyle="#000";drawBean(g,w/2,mid,size);boxWidth=size;
      }else if(item.logo){
        const l=item.logo,ratio=Math.min((width-10)/l.width,space/l.height);
        const lw=Math.max(1,Math.floor(l.width*ratio)),lh=Math.max(1,Math.floor(l.height*ratio));
        const x=Math.round((w-lw)/2),y=Math.round(mid-lh/2);
        logoBox={x,y,lw,lh};
        g.drawImage(l.source,l.left,l.top,l.width,l.height,x,y,lw,lh);
        boxWidth=lw;
      }else{
        const inset=frame?(portrait?14:9):2;
        const name=fit(item.brand,width-38,space-inset*2,portrait?60:39,800);
        if(name){
          boxWidth=2*Math.ceil((name.tw+(frame?(portrait?48:34):0))/2);
          if(frame){
            const boxHeight=Math.ceil(name.th+2*inset),left=(w-boxWidth)/2,y=Math.round(mid-boxHeight/2);
            g.fillStyle="#000";g.fillRect(left,y,boxWidth,boxHeight);
            g.fillStyle="#fff";g.fillRect(left+3,y+3,boxWidth-6,boxHeight-6);
          }
          brandLines=draw(name,mid);
        }
      }
      if(style!==1&&boxWidth)wings(boxWidth+36,mid);
    }
    if(key==="title"){
      const max=portrait?100:style===1?72:64;
      if(reverse){
        const bh=Math.floor(lane*.93);
        g.fillStyle="#000";g.fillRect(pad,Math.round(mid-bh/2),width,bh);
      }
      titleLines=draw(fit(title,width-(reverse?26:6),lane*(reverse ? .72 : .82),max,800,
        detailed?null:splitCountry?cap?.bean:cap?.title),mid,reverse);
    }
    if(key==="detail"){
      const blocks=details.get(cells);
      if(cells.length===2){
        const delta=(width+gutter)/4;
        blocks.forEach((block,i)=>draw(block,mid,false,w/2+(i?delta:-delta)));
        g.fillStyle="#000";
        g.fillRect(Math.round(w/2)-1,Math.round(mid-lane*.27),2,Math.round(lane*.54));
      }else{
        const lines=draw(blocks[0],mid);
        if(cells[0]===cap.process)methodLines=lines;
      }
    }
    if(key==="origin")draw(fit(origin,width-8,lane*.82,portrait?46:31,600,fullOrigin),mid);
    if(key==="method")methodLines=draw(fit(method,width-6,lane*.82,portrait?50:32,600,fullMethod),mid);
    if(key==="notes"){
      const extra=portrait?14:7;
      rule(pad,top+extra*.42,width);
      const flavor=detailed?"风味："+notes:notes;
      font(portrait?31:22,700);
      const wrap=g.measureText(flavor).width>width-14;
      draw(fit(flavor,width-12,lane*.70,portrait?53:37,700,
        !detailed&&cap&&"风味："+notes,wrap),mid+extra*.55);
    }
    if(key==="date"){
      const stamp=fit(date,width-8,lane*.76,portrait?37:26,600);
      draw(stamp,mid+1);
      if(style===1&&stamp)wings(stamp.tw+34,mid+1);
    }
    top+=lane;
  }
  const img=g.getImageData(0,0,w,h),d=img.data;
  for(let i=0;i<d.length;i+=4)d[i]=d[i+1]=d[i+2]=ink(d[i],d[i+1],d[i+2])?0:255;
  g.putImageData(img,0,0);
  if(logoBox){
    const {x,y,lw,lh}=logoBox;logoBlank=true;
    for(let r=y;r<y+lh&&logoBlank;r++)for(let c=x;c<x+lw;c++)if(!d[(r*w+c)*4]){logoBlank=false;break}
  }
  return {img,minHeight,overflow,problemField,logoBlank,brandLines,titleLines,methodLines};
}
