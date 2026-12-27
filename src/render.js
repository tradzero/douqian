"use strict";
// 以 8 点/mm 排版。白带上下各 2 mm 为示意留白，实际传输 64 行。
const ink = (r,g,b) => 30*r+59*g+11*b < 12500;
function drawBean(ctx,x,y,size) {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(0.59);
  ctx.scale(size/48,size/48);
  ctx.beginPath();
  ctx.ellipse(0,0,18.7,25.6,0,0,Math.PI*2);
  ctx.fill();
  ctx.strokeStyle=ctx.fillStyle==="#ffffff"?"black":"white";
  ctx.lineWidth=3.8;
  ctx.beginPath();
  ctx.moveTo(4,-28);
  ctx.bezierCurveTo(-14,-4,12,4,-4,28);
  ctx.stroke();
  ctx.restore();
}
// 在白底上缩小、裁掉标志周围的空白。只在内存保留小图。
function logoBitmap(bitmap) {
  const ratio=Math.min(1,768/Math.max(bitmap.width,bitmap.height));
  const c=document.createElement("canvas");
  const w=c.width=Math.max(1,Math.round(bitmap.width*ratio));
  const h=c.height=Math.max(1,Math.round(bitmap.height*ratio));
  const g=c.getContext("2d",{willReadFrequently:true});
  g.fillStyle="white";g.fillRect(0,0,w,h);
  g.imageSmoothingQuality="high";g.drawImage(bitmap,0,0,w,h);
  const data=g.getImageData(0,0,w,h).data;
  let left=w,top=h,right=-1,bottom=-1;
  for(let y=0,p=0;y<h;y++)for(let x=0;x<w;x++,p+=4){
    if(!ink(data[p],data[p+1],data[p+2]))continue;
    left=Math.min(left,x);right=Math.max(right,x);
    top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  if(right<0)throw Error("图中没有可打印的深色区域，请使用浅底深色 Logo。");
  return {source:c,left,top,width:right-left+1,height:bottom-top+1};
}
// 保留完整的字符和标点。用字形宽度选择均衡的断点，优先空格、词界和英文大小写交界。
const clusters=typeof Intl.Segmenter==="function"?new Intl.Segmenter("zh",{granularity:"grapheme"}):null;
const words=typeof Intl.Segmenter==="function"?new Intl.Segmenter("zh",{granularity:"word"}):null;
// 按风味词条试排两行。换行本身是分隔，行内保留间隔号。
function wrapFlavors(g,text){
  const notes=text.split(/\s*·\s*/u);
  if(notes.length<2||text.length>512)return [text];
  const separator=text.includes(" · ")?" · ":"·";
  let best=Infinity,lines=[text];
  for(let i=1;i<notes.length;i++){
    const a=notes.slice(0,i).join(separator),b=notes.slice(i).join(separator);
    const width=Math.max(g.measureText(a).width,g.measureText(b).width);
    if(width<best){best=width;lines=[a,b]}
  }
  return lines;
}
function breakText(g,text,count) {
  if(text.length>384)return [text];
  const chars=clusters?Array.from(clusters.segment(text),s=>s.segment):Array.from(text);
  const n=chars.length;
  if(n<count||count<2||n>96)return [text];
  const bounds=new Set(words?Array.from(words.segment(text),s=>s.index):[]);
  let offset=0;
  const widths=[0],cost=[0];
  const chinese=/\p{Script=Han}/u;
  // 直引号靠配对判断方向。与内容之间有空格时也禁止在此断行。
  const forbidden=new Set(),preferred=new Set(),open=new Set();
  for(let i=0;i<n;i++){
    const c=chars[i];
    let start=/^[“‘「『《【]$/.test(c),end=/^[”’」』》】]$/.test(c);
    if(/^["＂']$/.test(c)){
      if(c==="'"&&/[a-z]$/i.test(chars[i-1]||"")&&/^[a-z]/i.test(chars[i+1]||""))continue;
      if(open.has(c)){end=true;open.delete(c)}
      else{start=true;open.add(c)}
    }
    if(start){
      preferred.add(i);
      for(let k=i+1;k<n;k++){forbidden.add(k);if(chars[k].trim())break}
    }
    if(end){
      preferred.add(i+1);
      for(let k=i;k>0;k--){forbidden.add(k);if(chars[k-1].trim())break}
    }
  }
  for(let i=0;i<n;i++){
    const a=chars[i-1]||"",b=chars[i];
    const around=a+b;
    const clean=/\s/u.test(around)||/[-/·]/u.test(a);
    const camel=/[a-z][A-Z]/.test(around);
    const han=chinese.test(a)||chinese.test(b);
    let penalty=clean?0:camel?1:bounds.has(offset)?2:han?32:115;
    if(/[，、。·/）):：-]/u.test(b)||/[（(：]/u.test(a))forbidden.add(i);
    if(/^(?:浸渍|厌氧|日晒|水洗|干燥|红酒|氮气|氧化|化碳|咖啡|烘焙|精品|庄园|农场)$/.test(around))penalty+=65;
    if(b==="浸"&&chars[i+1]==="渍")penalty+=35;
    if(i)cost.push(forbidden.has(i)?Infinity:preferred.has(i)?-35:penalty);
    widths.push(widths[i]+g.measureText(b).width);
    offset+=b.length;
  }
  let best=Infinity,cuts=[];
  function score(i,j){
    const widthsHere=[widths[i],widths[j]-widths[i]];
    if(j<n)widthsHere.push(widths[n]-widths[j]);
    const hi=Math.max(...widthsHere),lo=Math.min(...widthsHere);
    const value=hi+(hi-lo)*.18+cost[i]+(cost[j]||0);
    if(value<best&&lo>0){best=value;cuts=j===n?[i]:[i,j]}
  }
  for(let i=1;i<n;i++){
    if(count===2)score(i,n);
    else for(let j=i+1;j<n;j++)score(i,j);
  }
  const parts=[...cuts,n].map((at,i)=>chars.slice(i?cuts[i-1]:0,at).join("").trim());
  return parts.every(Boolean)?parts:[text];
}

// 混合字体时部分画布只返回首段字形的边界。明显小于整行字宽时按整行居中。
function textBounds(m,size){
  const width=m.actualBoundingBoxLeft+m.actualBoundingBoxRight;
  return m.width-width>size*.5?{tw:m.width,left:0}:{tw:width,left:m.actualBoundingBoxLeft};
}
function paint(canvas, item, layout) {
  const w=item.mm*8;
  canvas.width=w;
  canvas.height=64;
  const g=canvas.getContext("2d",{willReadFrequently:true});
  g.fillStyle="white";g.fillRect(0,0,w,64);
  g.beginPath();g.rect(0,4,w,56);g.clip();
  g.fillStyle="black";
  g.textBaseline="alphabetic";
  let minHeight=Infinity,overflow=false,problemText="";
  const pad=Math.max(6,Math.round(w*.025));
  const estateCountry=item.estate&&!item.useTitle&&item.country&&item.bean.startsWith(item.country+" ");
  const title=estateCountry?item.bean.slice(item.country.length+1):item.bean;
  const subtitle=item.origin;
  const meta=[item.process,item.roast].filter(Boolean).join(" · ");
  const date=dateText(item);
  const info=[meta,date,item.notes].filter(Boolean);
  const face='-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
  const logo=item.logo;
  const brand=item.brand||"";
  let markMax=Math.min(180,Math.round(w*.28));
  let markHeight=layout===2?42:48;
  let symbol=item.icon ? Math.min(48,Math.round(w*.13)) : 0;
  let brandLines=[],logoBox=null,methodLines=item.process?[item.process]:[],titleLines=[title];
  const join=(parts,sep=" · ")=>parts.filter(Boolean).join(sep);
  const roastDate=join([item.roast,date]);
  const cap=item.headings===false?null:item.captions;
  const fullMeta=cap&&join([cap.process,cap.roast],"  ");
  const fullRoastDate=cap&&join([cap.roast,date]);
  function type(size,weight=600,space=0){
    g.font=weight+" "+size+"px "+face;
    if("letterSpacing" in g)g.letterSpacing=space+"px";
  }
  function fit(text,width,height,weight,limit,spacing=0,fitSpacing=false){
    if(!text||text.length>512)return null;
    for(let size=limit;size>=6;size--){
      const preferred=size>=13&&("letterSpacing" in g)?spacing:0;
      for(let tracking=preferred;tracking>=0;tracking--){
        type(size,weight,tracking);
        const m=g.measureText(text);
        const {tw,left}=textBounds(m,size);
        const th=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent;
        if(tw<=width-2&&th<=height&&tw>=1&&th>=1)return {m,tw,th,size,left};
        if(!fitSpacing||th>height)break;
      }
    }
    return null;
  }
  function line(text,x,y,width,height,weight,limit,spacing=0,fitSpacing=false) {
    if(!text)return;
    const measured=fit(text,width,height,weight,limit,spacing,fitSpacing);
    if(!measured){overflow=true;problemText=text;return}
    const {m,tw,th,left}=measured;
    if(!overflow&&th<minHeight)problemText=text;
    minHeight=Math.min(minHeight,th);
    g.fillText(text,Math.round(x+(width-tw)/2+left),
      Math.round(y+(height-th)/2+m.actualBoundingBoxAscent));
  }
  function wrap(text,count,weight=600){
    type(20,weight);
    return breakText(g,text,count);
  }
  function smallest(lines,width,h=15,weight=600,limit=17){
    return Math.min(...lines.filter(Boolean).map(s=>fit(s,width,h,weight,limit)?.th||0));
  }
  // 先用原始内容规划行列，再按每行的实际字宽补抬头。抬头不能挤掉内容。
  function labelled(raw,full,width,h,limit){
    if(!raw||!full||raw===full)return raw;
    const box=fit(full,width,h,600,limit);
    return box&&box.th>=12?full:raw;
  }
  function displayTitle(width,h,limit){
    if(!cap||item.useTitle||item.estate)return titleLines;
    const names=titleLines.length===1?[cap.title]:
      titleLines[0]===item.country&&title===titleLines.join(" ")?[cap.country,cap.bean]:null;
    if(!names)return titleLines;
    const minSize=Math.max(15,Math.min(...titleLines.map(v=>fit(v,width,h,700,limit)?.size||0))*.88);
    return names.every(v=>(fit(v,width,h,700,limit)?.size||0)>=minSize)?names:titleLines;
  }
  function stack(lines,x,y,width,height,weight,maxSize,gap=2) {
    const h=Math.floor((height-gap*(lines.length-1))/lines.length);
    lines.forEach((s,i)=>line(s,x,y+i*(h+gap),width,h,weight,maxSize));
  }
  if(logo){
    const scale=Math.min(markMax/logo.width,markHeight/logo.height);
    symbol=Math.max(1,Math.round(logo.width*scale));
    const h=Math.max(1,Math.round(logo.height*scale));
    logoBox={w:symbol,h,y:Math.floor((64-h)/2)};
  }else if(brand){
    type(21,700);
    brandLines=[brand];
    if(g.measureText(brand).width>markMax-12){
      brandLines=wrap(brand,2,700);
      const twoHeight=()=>smallest(brandLines,markMax-8,(markHeight-10)/2,700,19);
      if(twoHeight()<12)markMax=Math.min(220,Math.round(w*.31));
      const two=twoHeight();
      if(two<12){
        const three=wrap(brand,3,700);
        const tall=layout===2?50:52;
        if(three.length===3&&smallest(three,markMax-8,Math.floor((tall-12)/3),700,17)>two){
          brandLines=three;markHeight=tall;
        }
      }
    }
    type(21,700);
    symbol=Math.min(markMax,Math.max(44,Math.ceil(Math.max(...brandLines.map(s=>g.measureText(s).width)))+14));
  }
  const iconRoom=symbol ? symbol+((brand||logo)?Math.max(7,Math.round(w*.023)):Math.round(symbol*.23)) : 0;
  function rows(values,x,width,labels) {
    if(item.notes&&values.at(-1)===item.notes&&smallest([item.notes],width)<12){
      const compact=item.notes.replace(/\s*·\s*/g,"·");
      type(14,600);
      const pair=wrapFlavors(g,compact);
      const split=values.length<4&&pair.length===2&&smallest([compact],width)<12&&
        smallest(pair,width,12,600,14)>smallest([compact],width);
      values=[...values.slice(0,-1),...(split?pair:[compact])];
      if(cap)labels=[...labels.slice(0,-1),"风味："+(split?pair[0]:compact)];
    }
    const n=values.length;
    if(!n)return;
    if(n===4){stack(values.map((v,i)=>labelled(v,labels[i],width,12,14)),x,5,width,54,600,14);return}
    const gap=n===3?4:6;
    const height=n===3?15:n===2?22:42;
    const y=(64-(height*n+gap*(n-1)))/2;
    const size=n===3?17:n===2?24:34;
    values.forEach((s,i)=>{
      const text=labelled(s,labels[i],width,height,size);
      line(text,x,y+i*(height+gap),width,height,600,size,1,values!==info||s===date||s!==text);
    });
  }
  function drawMark(x,invert) {
    if(logo){
      const {w,h,y}=logoBox;
      logoBox.x=x;
      g.save();
      g.imageSmoothingQuality="high";
      g.drawImage(logo.source,logo.left,logo.top,logo.width,logo.height,x,y,w,h);
      if(invert){
        g.globalCompositeOperation="difference";
        g.fillStyle="white";g.fillRect(x,y,w,h);
      }
      g.restore();
    }else if(brand){
      const y=(64-markHeight)/2;
      g.save();
      g.strokeStyle=g.fillStyle;g.lineWidth=2;
      if(item.frame!==false)g.strokeRect(x+1,y+1,symbol-2,markHeight-2);
      if(brandLines.length===1)line(brand,x+4,y+4,symbol-8,markHeight-8,700,24,0);
      else if(brandLines.length===3)stack(brandLines,x+4,y+4,symbol-8,markHeight-8,700,17);
      else{
        const h=(markHeight-10)/2;
        line(brandLines[0],x+4,y+4,symbol-8,h,700,19);
        line(brandLines[1],x+4,33,symbol-8,h,700,19);
      }
      g.restore();
    }else if(item.icon)drawBean(g,x+symbol/2,32,invert?symbol*.83:symbol);
  }
  function planTitle(area){
    if(item.estate){
      titleLines=[join([estateCountry?item.country:"",item.estate]," "),title];
      return;
    }
    // 品牌替换豆名时也能换行。普通短标题保留原来的位置和字距。
    if(item.country&&!item.useTitle&&title.startsWith(item.country+" ")){
      const name=title.slice(item.country.length+1);
      if(/^["＂“‘「『]/.test(name)&&smallest([title],area,32,700,32)<19){
        const split=[item.country,name];
        if(smallest(split,area,18,700,20)>=15){titleLines=split;return}
      }
    }
    if((item.useTitle||title.length>9)&&smallest([title],area,32,700,32)<18){
      const split=wrap(title,2,700);
      if(smallest(split,area,18,700,20)>smallest([title],area,32,700,32))titleLines=split;
    }
  }
  function nameBlock(x,width,invert,extra) {
    g.fillStyle=invert?"white":"black";
    drawMark(x,invert);
    const area=width-iconRoom, left=x+iconRoom;
    planTitle(area);
    // 64 点标签上，备注和重量挤小了整行时才拆成第三行。
    const d=item.details;
    const primary=d&&join([item.useTitle?item.country:"",d.variety,d.altitude],"  ");
    const secondary=d&&join([d.remark,d.weight],"  ");
    const separate=primary&&secondary&&!extra&&
      smallest([subtitle],area,16,600,18)<12&&smallest([primary],area,13,600,16)>=9&&
      smallest([secondary],area,12,600,14)>=10;
    if(separate){
      if(titleLines.length===2)stack(titleLines,left,invert?7:4,area,invert?23:26,700,15);
      else line(title,left,invert?7:4,area,23,700,25,1,true);
      line(primary,left,invert?31:32,area,13,600,16);
      line(labelled(secondary,cap&&join([cap.remark,cap.weight],"  "),area,12,14),left,invert?46:48,area,12,600,14);
    }else if(extra||titleLines.length>1){
      const bottom=[subtitle,extra].filter(Boolean);
      const room=invert?50:56, top=(64-room)/2;
      const small=titleLines.length+bottom.length===4?12:invert?13:15;
      const titleSpace=room-bottom.length*(small+2);
      const lane=Math.floor((titleSpace+2)/titleLines.length)-2;
      stack(displayTitle(area,lane,Math.min(32,titleSpace+2)),left,top,area,titleSpace,700,Math.min(32,titleSpace+2));
      bottom.forEach((s,i)=>line(labelled(s,i===0&&subtitle?cap?.origin:cap?.notes,area,small,17),left,top+titleSpace+2+i*(small+2),area,small,600,17,1,true));
    }else if(subtitle) {
      const main=displayTitle(area,invert?27:32,invert?29:35)[0];
      line(main,left,invert?8:5,area,invert?27:32,700,invert?29:35,1,main!==title);
      line(labelled(subtitle,cap?.origin,area,invert?15:16,invert?17:19),left,invert?40:43,area,invert?15:16,600,invert?17:19,2,true);
    } else {
      line(displayTitle(area,48,48)[0],left,8,area,48,700,48,1,true);
    }
    g.fillStyle="black";
  }
  if(layout===1) {
    drawMark(pad,false);
    const left=pad+iconRoom, area=w-pad-left;
    const detail=join([subtitle,meta,date],"   ");
    planTitle(area);
    const cramped=detail&&smallest([detail],area,item.notes?13:17,600,item.notes?15:19)<11.8;
    // 居中版可用两行放置完整字段，避免第一行过满而第二行只有一个风味。
    let detailed=null;
    if(cap&&titleLines.length===1&&detail){
      const row=(...parts)=>join(parts,"   ");
      const groups=[
        [row(cap.origin,fullMeta,date),cap.notes],
        [row(cap.origin,date),row(fullMeta,cap.notes)],
        [row(cap.origin,fullMeta),row(date,cap.notes)],
        [row(cap.origin,cap.process),row(fullRoastDate,cap.notes)]
      ];
      let score=0;
      for(const group of groups){
        const lines=group.filter(Boolean);
        const h=lines.length===1?17:13;
        const boxes=lines.map(s=>fit(s,area,h,600,h+2));
        if(boxes.some(b=>!b||b.th<12))continue;
        const value=Math.min(...boxes.map(b=>b.size))-.01*Math.max(...boxes.map(b=>b.tw));
        if(value>score){detailed=lines;score=value}
      }
    }
    if(detailed?.length===2){
      line(displayTitle(area,23,26)[0],left,4,area,23,700,26,1,true);
      detailed.forEach((s,i)=>line(s,left,31+i*16,area,13,600,15,0));
    }else if(detailed){
      line(displayTitle(area,31,35)[0],left,5,area,31,700,35,2,true);
      line(detailed[0],left,42,area,17,600,19);
    }else if(cramped||titleLines.length>1){
      // 按完整字段重排，优先保留处理法整行。内容过多时可用四行。
      const groups=[
        [detail,item.notes],
        [join([subtitle,item.process]," / "),join([roastDate,item.notes]," / ")],
        [join([item.process,roastDate]," / "),join([subtitle,item.notes]," / ")],
        [item.process,join([subtitle,roastDate,item.notes]," / ")],
        [subtitle,item.process,join([roastDate,item.notes]," / ")]
      ];
      if(item.process&&smallest([item.process],area)<12){
        const [a,b]=wrap(item.process,2);
        if(b){
          const combo=[join([subtitle,a]," / "),join([b,roastDate]," / "),item.notes];
          combo.wrap=[a,b];groups.push(combo);
        }
      }
      let best=-Infinity,choice=[];
      for(const group of groups){
        const lines=group.filter(Boolean);
        if(lines.length+titleLines.length>4)continue;
        const h=lines.length+titleLines.length===4?12:15;
        const grade=smallest(lines,area,h)-lines.length*.5;
        if(grade>best||!choice.length){
          best=grade;choice=lines;
          if(group.wrap)methodLines=group.wrap;
        }
      }
      const h=choice.length+titleLines.length===4?12:15;
      const topHeight=56-choice.length*(h+2);
      stack(displayTitle(area,Math.floor((topHeight+2)/titleLines.length)-2,26),left,4,area,topHeight,700,26);
      choice.forEach((s,i)=>line(s,left,6+topHeight+i*(h+2),area,h,600,17));
    }else if(item.notes && detail) {
      line(displayTitle(area,23,26)[0],left,4,area,23,700,26,1,true);
      line(detail,left,31,area,13,600,15);
      line(labelled(item.notes,cap?.notes,area,13,15),left,47,area,13,600,15,1,true);
    } else if(detail || item.notes) {
      line(displayTitle(area,31,35)[0],left,5,area,31,700,35,2,true);
      line(detail||labelled(item.notes,cap?.notes,area,17,19),left,42,area,17,600,19);
    } else {
      line(displayTitle(area,48,50)[0],left,8,area,48,700,50,2,true);
    }
  } else {
    const stamp=layout===2;
    let gap=Math.max(6,Math.round(w*.026));
    let split=info.length ? Math.round(iconRoom+(w-iconRoom)*(stamp ? .48 : .525)) : w-pad;
    let values=info,extra="",edge=pad;
    let labels=cap?[fullMeta,date,cap.notes].filter(Boolean):[];
    const right=()=>w-edge-split-gap;
    if(item.process&&smallest([meta],right(),15,600,17)<13){
      gap=6;
      edge=Math.min(pad,7);
      values=[item.process,roastDate,item.notes].filter(Boolean);
      if(cap)labels=[cap.process,fullRoastDate,cap.notes].filter(Boolean);
      if(smallest([item.process],right())<12.6){
        const pair=wrap(item.process,2);
        if(pair.length===2&&smallest(pair,right())>smallest([item.process],right())){
          methodLines=pair;
          if(smallest(pair,right())<11.8){
            const three=wrap(item.process,3);
            if(three.length===3&&smallest(three,right(),12,600,14)>smallest(pair,right()))methodLines=three;
          }
          values=[...methodLines,roastDate,item.notes].filter(Boolean);
          if(cap)labels=[...methodLines,fullRoastDate,cap.notes].filter(Boolean);
          if(values.length>3){
            if(item.notes)extra=values.pop();
            if(stamp)split=Math.round(iconRoom+(w-iconRoom)*.53);
          }
        }
      }
      // 在较长日期和处理法同时出现时，比对两种放置烘焙程度的方法，保留用户选择的日期前缀。
      if(date&&item.roast&&smallest([roastDate],right())<12){
        const last=methodLines.length-1;
        const height=values.length===4?12:15;
        let best=smallest(values,right(),height);
        for(const sep of [" · ","·"]){
          const alternative=values.slice();
          alternative[last]=methodLines[last]+sep+item.roast;
          alternative[last+1]=date;
          const grade=smallest(alternative,right(),height);
          if(grade>best){
            values=alternative;best=grade;
            if(cap){
              labels[last]=(last===0?cap.process:methodLines[last])+sep+cap.roast;
              labels[last+1]=date;
            }
          }
        }
      }
    }
    if(cap&&values===info&&item.process&&item.roast){
      if(!date&&smallest([cap.process,cap.roast],right())>=12){
        values=[item.process,item.roast,item.notes].filter(Boolean);
        labels=[cap.process,cap.roast,cap.notes];
      }else if(smallest([fullMeta],right())<12){
        labels[0]=join(["处理："+item.process,"烘焙："+item.roast],"  ");
      }
    }
    if(stamp) {
      g.fillRect(edge,4,split-edge,56);
      nameBlock(edge+5,split-edge-10,true,extra);
    } else {
      nameBlock(edge,split-edge-(info.length?gap:0),false,extra);
    }
    rows(values,split+gap,right(),labels);
  }
  const img=g.getImageData(0,0,w,64), a=img.data;
  for(let p=0;p<a.length;p+=4){
    const c=ink(a[p],a[p+1],a[p+2])?0:255;
    a[p]=a[p+1]=a[p+2]=c;a[p+3]=255;
  }
  g.putImageData(img,0,0);
  let logoBlank=false;
  if(logoBox){
    const box=logoBox;
    logoBlank=true;
    for(let y=box.y;y<box.y+box.h&&logoBlank;y++)for(let x=box.x;x<box.x+box.w;x++){
      if(a[(y*w+x)*4]===(layout===2?255:0)){logoBlank=false;break}
    }
  }
  return {img,minHeight,overflow,problemText,logoBlank,brandLines,methodLines,titleLines};
}
