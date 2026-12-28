const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs');
const {createCanvas,GlobalFonts}=require('@napi-rs/canvas');
GlobalFonts.setAlias('Hiragino Sans GB','PingFang SC');
const html=fs.readFileSync(process.argv[2]||'dist/豆签-双机试用版.html','utf8');
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
const el={},make=id=>{
  const tag=html.match(new RegExp('<[^>]+id="'+id+'"[^>]*>'))?.[0]||'';
  const v=tag.match(/value="([^"]*)"/)?.[1]||'';
  return Object.assign(['preview','proof','pasteProof','canvas'].includes(id)?createCanvas(440,64):{},
  {id,value:v,defaultValue:v,checked:tag.includes(' checked'),dataset:{},style:{setProperty(){}},parentElement:{style:{}},open:false,focus(){},
   showModal(){this.open=true},close(){this.open=false},setAttribute(k,v){this[k]=v},
   children:[],replaceChildren(){this.children=[]},append(...args){this.children.push(...args)}})
};
const get=id=>el[id]??=make(id);
const layouts=[0,1,2].map(()=>{const canvas=make('canvas');return {...make('layout'),querySelector:s=>s==='canvas'?canvas:{}}});
get('layouts').querySelectorAll=()=>layouts;
const narrowViewport={matches:false,addEventListener(type,fn){if(type==='change')this.notify=fn}};
const env=vm.createContext({window:{isSecureContext:true,addEventListener(){},matchMedia:()=>narrowViewport},navigator:{userAgent:'Android'},
  document:{getElementById:get,createElement:make,querySelector:()=>make('tape')},setTimeout,clearTimeout});
vm.runInContext(scripts,env);
require('./sample.cjs')(env,true);
const ctx=el.preview.getContext('2d'),fill=ctx.fillText,lines=[];
ctx.fillText=function(s,x,y){lines.push([s,parseInt(ctx.font.split(' ')[1])]);return fill.call(ctx,s,x,y)};
const dir='test-results/labels';
fs.mkdirSync(dir,{recursive:true});
const source=['-','"耶加雪菲烘焙"','埃塞俄比亚','?','深烘','未知','?','>1500','?'];
function paste(rows){
  el.pasteOpen.onclick();el.pasteText.value=rows.join('\n');el.pasteText.oninput();
  assert(!el.pasteApply.disabled,el.pasteNotice.textContent);
  el.pasteApply.onclick();
}
function sample(name,i){
  lines.length=0;layouts[i].onclick();
  const r=vm.runInContext('raster',env);
  if(name){
    console.log(name,i,'min',r.minHeight,r.overflow?'OVERFLOW':'',lines.map(a=>a.join('@')).join(' | '));
    fs.writeFileSync(dir+'/'+name+'-'+i+'.png',el.preview.toBuffer('image/png'));
  }
  return {...r,text:lines.map(l=>l[0]).join('|'),drawn:lines.slice()};
}
function all(name){return [0,1,2].map(i=>sample(name,i))}
// 日期输入会先触发自身的处理，再冒泡到表单。宽屏恢复时所有缩略图都要用新内容。
{
  const paint=env.labelPaint;
  let calls=0;
  env.labelPaint=(...args)=>{calls++;return paint(...args)};
  for(const button of [el.b1Switch,el.lpSwitch]){
    button.onclick();
    narrowViewport.matches=true;
    narrowViewport.notify(narrowViewport);
    el.calendar.value='2024-02-29';
    el.withYear.checked=true;
    for(const target of [el.calendar,el.withYear,el.unknownDate]){
      if(target===el.unknownDate)target.checked=true;
      calls=0;
      target.oninput();
      el.fields.oninput({target});
      assert.equal(calls,1,target.id);
      assert.equal(el.roasted.value,target===el.unknownDate?'未知':'2024-02-29');
    }
    calls=0;
    el.bean.value+=' A';
    el.fields.oninput({target:el.bean});
    assert.equal(calls,1);
    narrowViewport.matches=false;
    narrowViewport.notify(narrowViewport);
    assert.equal(calls,3);
    for(const [i,tile] of layouts.entries()){
      const expected=createCanvas(1,1);
      paint(expected,env.readItem(),i);
      assert(tile.querySelector('canvas').toDataURL()===expected.toDataURL(),'stale thumbnail '+i);
    }
    // 只有角落两点的 Logo 缩印后会消失，普通与反白版式都应提醒。
    const bitmap=createCanvas(400,400),g=bitmap.getContext('2d');
    g.fillRect(0,0,1,1);g.fillRect(399,399,1,1);
    for(const blank of [true,false]){
      if(!blank)g.fillRect(0,0,400,400);
      const item={...env.readItem(),brand:'',logo:env.logoBitmap(bitmap)};
      for(const style of [0,2])assert.equal(paint(createCanvas(1,1),item,style).logoBlank,blank);
    }
  }
  env.labelPaint=paint;
  require('./sample.cjs')(env);
  console.log('PASS responsive thumbnails and single date rendering');
}
all('pincle');
paste(source);
const shot=all('ethiopia');
el.clearDate.onclick();all('no-date');
el.unknownDate.checked=true;el.unknownDate.oninput();el.headings.checked=false;el.headings.oninput();all('compact');
el.headings.checked=true;el.stock.value='50x30';el.b1Switch.onclick();all('b1');
require('./sample.cjs')(env);all('b1-default');
el.lpSwitch.onclick();require('./sample.cjs')(env);
el.process.value='氮气浸渍厌氧日晒后水洗干燥';all('long');

assert.deepEqual([...shot[0].titleLines],['埃塞俄比亚','"耶加雪菲烘焙"']);
for(const test of shot){
  assert.equal(test.overflow,false);assert(test.minHeight>=12);
  for(const bit of ['>1500 m','烘焙日期：未知','品种：?','海拔：','风味：?','深烘','"耶加雪菲烘焙"'])assert(test.text.includes(bit),test.text);
  assert(!test.text.includes('"|耶'),test.text);
}
for(const pair of ['""','“”','「」','『』','＂＂',"''"]){
  const name=pair[0]+'耶加雪菲烘焙'+pair[1];
  const text='埃塞俄比亚 '+name;
  const parts=env.breakText(ctx,text,2);
  assert.deepEqual([...parts],['埃塞俄比亚',name]);
  const split=env.breakText(ctx,text,3);
  assert(!split.some(s=>s.endsWith(pair[0])&&!s.endsWith(pair[1])||s===pair[0]||s===pair[1]));
  assert.equal(split.join('').replaceAll(' ',''),text.replaceAll(' ',''));
}
for(const [s,want] of [
  ['>1500','>1500 m'],['> 1,500m','>1500 m'],['＞１５００ 米','>1500 m'],['>= 1,500 M','>=1500 m'],
  ['约 1700米','约1700 m'],['1500+','1500+ m'],['≥1500 masl','≥1500 m'],['<1400 m','<1400 m'],
  ['海拔：1650M','1650 m'],['海拔 1600m 至 1800米','1600–1800 m'],['1600-1800','1600–1800 m'],
  ['1000/1300','1000/1300 m'],['1000 米 ／ 1300M','1000/1300 m'],['1,000/1,300 m','1000/1300 m'],
  ['1000/1200/1300','1000/1200/1300 m'],['1000/',''],['1000//1300',''],
  ['?','?'],['未知','未知'],['不详','不详'],['1800mm',''],['>',''],['deep roast','']
])assert.equal(env.formatAltitude(s),want,s);
for(const text of ['?','？','未知','不详','unknown','烘焙日期：未知','2024-02-29','-']){
  const rows=[...source];rows[5]=text;paste(rows);
  const val=el.roasted.value,known=text.startsWith('2024');
  assert.equal(val,known?text:text==='-'?'':'未知');
  assert.equal(el.withYear.disabled,!known);assert.equal(el.unknownDate.checked,val==='未知');
  assert.equal(el.calendar.value,known?text:'');assert.equal(el.altitude.value,'>1500');
  assert.equal(el.pasteProof.toDataURL(),el.preview.toDataURL());
}
assert(env.parseBeanSheet('豆名：ABC\n烘焙日期：2026-02-29').error);
assert(env.parseBeanSheet('豆名：ABC\n海拔：浅烘').error);
el.dateStyle.value='on';el.unknownDate.checked=true;el.unknownDate.oninput();
assert.equal(env.dateText(env.readItem()),'烘焙日期：未知');
el.today.onclick();assert(!el.unknownDate.checked&&!el.withYear.disabled);
el.calendar.value='2026-12-25';el.calendar.oninput();assert.equal(env.dateText(env.readItem()),'烘焙于 12/25');
el.withYear.checked=true;el.withYear.oninput();assert.equal(env.dateText(env.readItem()),'烘焙于 2026-12-25');
el.clearDate.onclick();assert.equal(env.dateText(env.readItem()),'');assert(!el.unknownDate.checked&&el.withYear.disabled);
paste(source);
for(const mode of ['supvan','40x30','50x30','50x70']){
  if(mode==='supvan')el.lpSwitch.onclick();else{el.b1Switch.onclick();el.stock.value=mode}
  for(const headings of [true,false]){
    el.headings.checked=headings;
    for(const mm of mode==='supvan'?[30,45,53,55,60,100]:[55]){
      el.length.value=String(mm);
      for(let i=0;i<3;i++){
        const r=sample('',i);
        assert(!r.overflow,mode+mm+' '+r.text);
        const clean=r.text.replace(/[| ]/g,'');
        for(const s of ['埃塞俄比亚','"耶加雪菲烘焙"','>1500m','深烘','烘焙日期：未知'])assert(clean.includes(s),[mode,mm,i,s,r.text].join(' '));
        assert.equal((clean.match(/\?/g)||[]).length,3,r.text);
        if(!headings)assert(!/品种：|海拔：|豆名：|风味：|国家：/.test(r.text));
      }
    }
  }
}
console.log('PASS layout, unit, date, import and heading tests');
const presets=[...html.matchAll(/<option value="(\d+x\d+)"/g)].map(m=>m[1]);
assert.equal(new Set(presets).size,17);
for(const size of [...presets,'20x8','37x33','50x350'])assert(env.stockSize(size),size);
for(const size of ['19x30','51x30','40x7','40x351','40.1x30','40x30x2','40x030','',null])assert.equal(env.stockSize(size),null);
env.setStock('40x30');el.stock.onchange();
const slashRows=[...source];slashRows[7]='1000/1300';
paste(slashRows);
assert.equal(el.altitude.value,'1000/1300');
assert.equal(el.preview.width,472);assert.equal(el.preview.height,354);
assert.equal(vm.runInContext('captureDesign().settings.stock',env),'40x30');
for(const headings of [true,false]){
  el.headings.checked=headings;
  for(let i=0;i<3;i++)assert(sample('',i).text.includes('1000/1300 m'));
}
console.log('PASS B1 presets, size limits, slash altitude and 40x30 preview');
const nine=['Pincle','卡马文迪','肯尼亚','水洗','浅烘','12/16','SL28/SL34','1000/1300','李子,黄糖,绿茶'];
for(const [raw,formatted] of [['20','20g'],['12.5 克','12.5g'],['２５０Ｇ','250g'],['1kg','1kg'],['0',''],['-3g',''],['20mg','']]){
  assert.equal(env.formatWeight(raw),formatted);
}
assert(env.parseBeanSheet('豆名：蜜桃\n重量：-2').error);
const named=env.parseBeanSheet('豆名：蜜桃\n净重：20 克\n风味：花香\n备注：混装');
assert.equal(named.fields.origin,'混装');assert.equal(named.fields.notes,'花香');assert.equal(named.fields.weight,'20g');
paste([...nine,'20']);assert.equal(el.weight.value,'20g');assert.equal(el.origin.value,'');
paste([...nine,'20','混装']);
el.headings.checked=true;
for(const size of ['40x30','50x30','50x70']){
  env.setStock(size);
  for(const [style,row] of all('weight-'+size).entries()){
    assert(!row.overflow&&row.minHeight>=12,row.text);
    const sizes=new Map(row.drawn),flavor='李子 · 黄糖 · 绿茶';
    for(const word of ['品种：|SL28/SL34','海拔：|1000/1300 m','处理法：|水洗','烘焙程度：|浅烘','备注：|混装','重量：|20g','风味：|'+flavor])assert(row.text.includes(word),row.text);
    const details=['SL28/SL34','1000/1300 m','水洗','浅烘'].map(s=>sizes.get(s));
    const title=style===1?'卡马文迪':'肯尼亚 卡马文迪';
    assert.deepEqual([...row.titleLines],[title]);
    assert.equal(sizes.has('国家：'),style===1);
    assert(sizes.get(title)>sizes.get(flavor)&&sizes.get(flavor)>Math.max(...details),row.text);
    assert(Math.max(sizes.get('混装'),sizes.get('20g'))<Math.min(...details),row.text);
    assert(row.text.indexOf(flavor)<row.text.indexOf('品种')&&row.text.indexOf('备注')>row.text.indexOf('浅烘'));
    assert.doesNotMatch(row.text,/：：|肯尼亚：/);
    assert.equal(row.text.match(/·/g)?.length,2);
  }
}
env.setStock('40x30');el.headings.checked=false;
const compact=sample('',0).text;
assert(compact.includes('20g')&&compact.includes('混装')&&!/重量|备注|风味|海拔|品种/.test(compact));
assert(compact.includes('李子 · 黄糖 · 绿茶'));
const manyNotes=[...nine];manyNotes[8]='红茶,榛子,太妃糖,奶油,焦糖';
paste(manyNotes);
for(const headings of [false,true]){
  el.headings.checked=headings;
  for(let i=0;i<3;i++){
    const r=sample('',i);
    assert(!r.overflow&&r.minHeight>=12,r.text);
    assert(r.text.replace(/[|\s]/g,'').includes('红茶·榛子·太妃糖·奶油·焦糖'),r.text);
    assert.equal(r.text.includes('风味：'),headings,r.text);
  }
}
// 横线出现在品牌和日期的内侧；没有相应内容时不保留空线。
function countRules(r){
  const {width,height,data}=r.img;
  let lines=0,inRule=false;
  for(let y=0;y<height;y++){
    let ink=0;
    for(let x=0;x<width;x++)if(data[4*(y*width+x)]===0)ink++;
    const rule=ink>width*.85;
    if(rule&&!inRule)lines++;
    inRule=rule;
  }
  return lines;
}
for(const brand of ['Pincle','-'])for(const date of ['12/16','-']){
  const rows=[...nine];rows[0]=brand;rows[5]=date;paste(rows);
  assert.equal(countRules(sample('',0)),Number(brand!=='-')+Number(date!=='-'));
}
const longFlavors=['白色茉莉花','佛手柑','柠檬红茶','黄桃','蜂蜜','黑巧克力','杏仁'];
const flavorSheet=[...nine];flavorSheet[8]=longFlavors.join(',');
paste(flavorSheet);
for(const headings of [true,false]){
  el.headings.checked=headings;
  for(let i=0;i<3;i++){
    const r=sample('',i);
    assert(!r.overflow&&r.minHeight>=12,r.text);
    for(const value of longFlavors)assert(r.text.includes(value),r.text);
    assert.doesNotMatch(r.text,/(^|\|)\s*[·：]|·\s*(\||$)/);
    assert.equal(r.text.includes('风味：'),headings,r.text);
  }
}
el.headings.checked=true;
env.setStock('50x70');
paste([...nine,'-','-','Hacienda La Esmeralda']);
assert(sample('',0).text.includes('Hacienda La Esmeralda'));
env.setStock('40x30');
el.lpSwitch.onclick();paste(flavorSheet);
for(const style of [0,2]){
  const r=sample('',style);
  for(const value of longFlavors)assert(r.text.includes(value),r.text);
  assert(!r.overflow&&r.minHeight>=8,r.text);
}
el.b1Switch.onclick();
console.log('PASS matching title font, conditional rules, punctuation and whole flavor wrapping');
el.headings.checked=true;
const longRemark='混装，手冲温度 92 度';
paste([...nine,'250g',longRemark]);
for(let i=0;i<3;i++){
  const row=sample('',i);
  assert(!row.overflow&&row.minHeight>=12,row.text);
  for(const text of [longRemark,'250g','1000/1300 m','SL28/SL34','12/16'])assert(row.text.includes(text),row.text);
  assert(row.text.indexOf('250g')<row.text.indexOf(longRemark));
}
paste([...nine,'20','混装']);
el.headings.checked=true;el.weight.value='abc';el.fields.oninput();assert(el.save.disabled&&el.print.disabled);
paste(nine);assert.equal(el.weight.value,'');assert.equal(el.origin.value,'');assert(!sample('',0).text.includes('重量'));
el.weightPick.onclick();el.presets.children.find(b=>b.textContent==='20g').onclick();
assert.equal(el.weight.value,'20g');el.lpSwitch.onclick();
for(let i=0;i<3;i++)assert(sample('',i).text.includes('20g'));
paste([...nine,'20','混装']);
for(const i of [0,2]){
  const r=sample('',i);
  assert(!r.overflow&&r.minHeight>=8,r.text);
  for(const text of ['SL28/SL34','1000/1300 m','混装','20g'])assert(r.text.includes(text),r.text);
}
paste(nine);
console.log('PASS optional weight, remarks, legacy paste, presets and B1 headings');
const estateSheet=[...nine,'20','混装','山谷庄园'];
const labeledEstate=env.parseBeanSheet('庄园：山谷庄园\n豆名：卡马文迪\n国家：肯尼亚');
assert.equal(labeledEstate.fields.estate,'山谷庄园');
assert.equal(labeledEstate.fields.bean,'卡马文迪');
assert.equal(env.parseBeanSheet('庄园：旧名称').fields.bean,'旧名称');
assert(env.parseBeanSheet('豆名：豆子\n庄园：甲\n庄园：乙').error);
assert.equal(env.estateName('纯净庄园',''),null);
for(const space of ['',' ','                     ']){
  const sheet=[...nine];sheet[1]='山谷庄园'+space+'卡马文迪';
  paste(sheet);assert.equal(el.estate.value,'山谷庄园');assert.equal(el.bean.value,'卡马文迪');
}
paste(estateSheet);
assert.equal(el.estate.value,'山谷庄园');assert.equal(el.origin.value,'混装');
assert.equal(vm.runInContext('captureDesign().values.estate',env),'山谷庄园');
for(const model of [el.lpSwitch,el.b1Switch]){
  model.onclick();
  for(const mode of [true,false]){
    el.headings.checked=mode;
    for(let i=0;i<3;i++){
      const row=sample('',i),text=row.text.replace(/[| ]/g,'');
      assert(!row.overflow&&row.minHeight>=(model===el.lpSwitch?8:12),row.text);
      for(const word of ['肯尼亚','山谷庄园','卡马文迪','SL28/SL34','1000/1300m','20g','混装'])assert(text.includes(word),row.text);
      assert.equal(text.split('山谷庄园').length,2);
      if(model===el.b1Switch)assert.deepEqual([...row.titleLines],['卡马文迪']);
    }
  }
}
el.headings.checked=true;el.estate.value='';el.bean.value='山谷庄园            卡马文迪';el.fields.oninput();
assert(!el.splitEstate.hidden);assert.equal(el.estate.value,'');
const oldProof=el.preview.toDataURL();
el.splitEstate.onclick();assert.equal(el.estate.value,'山谷庄园');assert.equal(el.bean.value,'卡马文迪');
assert.equal(el.preview.toDataURL(),oldProof);assert(el.splitEstate.hidden);
paste(nine);assert.equal(el.estate.value,'');el.lpSwitch.onclick();
console.log('PASS separate estate, legacy names, 12-line import, both printers and split preview');
env.location={protocol:'file:',pathname:'/local/bean.html'};
const store=new Map();
env.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
const favorites=()=>el.savedTags.children.map(group=>group.children[0].textContent);
const chooseFavorite=i=>el.savedTags.children[i].children[0].onclick();
for(const key of ['country','estate','variety','process','brandName','notes']){
  assert(!html.includes('id="'+key+'Tags"'),key+' should have no saved tags under the input');
}
el.estatePick.onclick();el.customChoice.value='山谷庄园';el.customChoice.oninput();el.saveTag.onclick();
assert.deepEqual(favorites(),['山谷庄园']);assert(el.saveTag.disabled);
assert.equal(el.saveTagText.textContent,'已保存');
el.manageTags.onclick();assert.equal(el.tagSection.dataset.manage,'true');
el.pickerDone.onclick();assert.equal(el.estate.value,'山谷庄园');
el.estate.value='';el.estatePick.onclick();assert.equal(el.tagSection.dataset.manage,'false');
chooseFavorite(0);assert(!el.picker.open);assert.equal(el.estate.value,'山谷庄园');
for(const [key,value] of [['process','日晒'],['brandName','山谷咖啡']]){
  el[key+'Pick'].onclick();assert(el.tagSection.hidden);
  el.customChoice.value=value;el.customChoice.oninput();el.saveTag.onclick();
  assert.deepEqual(favorites(),[value]);assert(!el.presets.children.some(b=>b.textContent===value));
  el.pickerCancel.onclick();el[key+'Pick'].onclick();chooseFavorite(0);
  assert.equal(el[key].value,value);assert(!el.picker.open);
}
el.varietyPick.onclick();
el.customChoice.value='SL28 / SL34、sl28';el.customChoice.oninput();el.saveTag.onclick();
assert.deepEqual(favorites(),['SL28','SL34']);
el.pickerDone.onclick();
el.varietyPick.onclick();chooseFavorite(0);assert(el.picker.open);
assert.equal(el.customChoice.value,'SL34');el.pickerDone.onclick();assert.equal(el.variety.value,'SL34');
env.location.pathname='/another/bean.html';
el.varietyPick.onclick();assert.deepEqual(favorites(),[]);el.pickerCancel.onclick();
env.location.pathname='/local/bean.html';
el.varietyPick.onclick();assert.deepEqual(favorites(),['SL28','SL34']);el.pickerCancel.onclick();
env.setNotes(['绿茶']);
el.newNote.value='白桃, 桂花、白桃；Mango，mango';
el.pickNotes.onclick();
assert.equal(el.customChoice.value,el.newNote.value);
el.saveTag.onclick();
assert.deepEqual(favorites(),['白桃','桂花','Mango']);
assert.equal(el.notes.value,'绿茶');
assert.equal(el.saveTagText.textContent,'保存已选');
el.saveTag.onclick();
assert.deepEqual(favorites(),['绿茶','白桃','桂花','Mango']);
el.flavorDone.onclick();
assert.equal(el.notes.value,'绿茶 · 白桃 · 桂花 · Mango');
el.pickNotes.onclick();chooseFavorite(2);assert.equal(el.notes.value,'绿茶 · 白桃 · 桂花 · Mango');
el.flavorDone.onclick();assert.equal(el.notes.value,'绿茶 · 白桃 · Mango');
el.pickNotes.onclick();chooseFavorite(2);el.flavorDone.onclick();assert.equal(el.notes.value,'绿茶 · 白桃 · Mango · 桂花');
el.pickNotes.onclick();el.emptyFlavors.onclick();el.flavorBack.onclick();
assert.equal(el.notes.value,'绿茶 · 白桃 · Mango · 桂花');
assert.equal(el.noteChips.children.length,4);
el.noteChips.children[0].onclick();assert.equal(el.notes.value,'白桃 · Mango · 桂花');
assert.equal(env.readTags('notes').length,4);
env.localStorage.setItem=()=>{throw Error('full')};
el.pickNotes.onclick();el.customChoice.value='乌龙';el.customChoice.oninput();el.saveTag.onclick();
assert.equal(el.tagNotice.dataset.error,'true');assert.equal(favorites().length,4);
assert.equal(el.customChoice.value,'乌龙');
el.flavorDone.onclick();assert(el.notes.value.endsWith(' · 乌龙'));
console.log('PASS custom flavor tags, saving selected flavors, cancellation and storage failure');
el.countryPick.onclick();el.customChoice.value='中国';el.customChoice.oninput();el.saveTag.onclick();
assert.equal(el.tagNotice.dataset.error,'true');assert.equal(favorites().length,0);
el.pickerDone.onclick();assert.equal(el.country.value,'中国');
console.log('PASS tag storage scope, multiple choices and storage failure');

// 只模拟剪贴板，导入前不应读取设备、改动编辑内容或保存豆卡。
async function photoImport(){
  const draft=el.bean.value;
  const sheet=['品牌：Pincle','豆名：晨雾','国家：哥伦比亚','处理方式：水洗','烘焙程度：浅烘','烘焙日期：2024-02-29',
    '品种：波旁 / 铁皮卡','海拔：1600-1800','风味：桃子，红茶，蜂蜜','重量：250 克','备注：-','庄园：山谷庄园'];
  const named=sheet.join('\n');
  const reply=['```text',...sheet,'```'].join('\r\n');
  const table=['| 字段 | 内容 |','| :--- | ---: |',...sheet.map(s=>'| '+s.replace('：',' | ')+' |')].join('\n');
  const bullets=sheet.map(s=>'- **'+s.replace('：','**：**')+'**').join('\n');
  const expected=env.parseBeanSheet(named).fields;
  for(const text of [table,bullets,reply,'以下是豆单：\n'+reply+'\n请核对日期。']){
    assert.deepEqual(env.parseBeanSheet(text,true).fields,expected);
    assert.deepEqual(env.parseBeanSheet(text).fields,expected);
  }
  assert.equal(env.parseBeanSheet('**豆名：** 晨雾\n**国家：哥伦比亚**\n`重量`:`20g`',true).fields.weight,'20g');
  assert(env.parseBeanSheet('豆名：另一款\n'+reply,true).error);
  assert(env.parseBeanSheet(reply+'\n'+reply,true).error);
  assert(env.parseBeanSheet('豆名：-\n国家：未标注',true).error);
  let reads=0,clip='';
  env.navigator.clipboard={writeText:async text=>{clip=text},readText:async()=>{reads++;return clip}};
  el.toolsOpen.onclick();
  await el.copyPrompt.onclick();
  assert.equal(reads,0);
  assert.equal(clip,el.photoPrompt.value);
  assert.deepEqual(clip.split('\n').slice(-12),sheet.map(line=>line.split('：')[0]+'：-'));
  assert.match(clip,/仅未标烘焙日时填明确的生产日期/);
  assert.match(clip,/豆名可能是品种名.*先问我.*等待回复/);
  const confirmed=env.parseBeanSheet(reply.replace('晨雾','铁皮卡').replace('波旁 / 铁皮卡','铁皮卡'),true);
  assert.equal(confirmed.fields.bean,'铁皮卡');
  assert.equal(confirmed.fields.variety,'铁皮卡');
  assert.equal(confirmed.item.details.variety,'铁皮卡');
  const sparse=reply.replace('波旁 / 铁皮卡','-').replace('桃子，红茶，蜂蜜','青苹果，柠檬汽水，蜂蜜红茶');
  const fields=env.parseBeanSheet(sparse,true).fields;
  assert.equal(fields.bean,'晨雾');
  assert.equal(fields.variety,'');
  assert.equal(fields.notes,'青苹果 · 柠檬汽水 · 蜂蜜红茶');
  assert.equal(fields.roasted,'2024-02-29');
  assert(!clip.includes(draft));
  await el.pasteReply.onclick();
  assert.match(el.replyNotice.textContent,/还是提示词/);assert(el.toolsDialog.open);
  clip='与咖啡无关的文字';
  await el.pasteReply.onclick();assert(el.toolsDialog.open&&!el.pasteDialog.open);
  clip=table.replace('晨雾','未标注');
  await el.pasteReply.onclick();
  assert(!el.replyNameRow.hidden&&el.pasteApply.disabled&&!el.pasteFields.hidden);
  el.replyName.value='自行命名';el.replyName.oninput();
  assert(!el.pasteApply.disabled&&!el.pasteSample.hidden);
  assert.equal(env.updatePaste().bean,'自行命名');assert.equal(env.updatePaste().estate,'山谷庄园');
  el.pasteCancel.onclick();el.toolsOpen.onclick();
  clip=reply;
  await el.pasteReply.onclick();
  assert(!el.toolsDialog.open&&el.pasteDialog.open&&el.pasteSource.hidden);
  assert(!el.pasteApply.disabled);assert.equal(el.bean.value,draft);
  assert.equal(el.replyName.value,'');assert(el.replyNameRow.hidden);
  el.pasteEdit.onclick();assert(!el.pasteSource.hidden);
  for(const wrong of [named.replace('晨雾','-'),named.replace('02-29','02-30'),named.replace('品牌：',''),
      named+'\n'+named,'庄园：山谷庄园',named.replace('250 克','约一包')]){
    el.pasteText.value=wrong;el.pasteText.oninput();assert(el.pasteApply.disabled,wrong);
    el.pasteApply.onclick();assert.equal(el.bean.value,draft);
  }
  el.pasteCancel.onclick();
  let finish;
  env.navigator.clipboard.readText=()=>new Promise(r=>finish=r);
  el.toolsOpen.onclick();const late=el.pasteReply.onclick();
  el.toolsClose.onclick();el.toolsOpen.onclick();
  finish(reply);await late;
  assert(el.toolsDialog.open&&!el.pasteDialog.open&&!el.pasteReply.disabled);
  delete env.navigator.clipboard;
  let selected=false;
  el.photoPrompt.select=()=>{selected=true};
  await el.copyPrompt.onclick();assert(selected&&el.promptHelp.open);
  await el.pasteReply.onclick();assert(el.pasteDialog.open&&!el.pasteSource.hidden);
  el.pasteText.value=reply;el.pasteText.oninput();el.pasteApply.onclick();
  assert.equal(el.bean.value,'晨雾');assert.equal(el.estate.value,'山谷庄园');
  assert.equal(el.notes.value,'桃子 · 红茶 · 蜂蜜');assert.equal(el.altitude.value,'1600–1800');
  assert.equal(el.weight.value,'250g');assert.equal(el.origin.value,'');
  assert.equal(el.variety.value,'波旁/铁皮卡');assert.equal(el.calendar.value,'2024-02-29');
  assert.equal(el.pasteProof.toDataURL(),el.preview.toDataURL());
  paste(nine);
  assert.equal(el.bean.value,'卡马文迪');assert(!el.pasteHint.hidden);
  console.log('PASS photo prompt, clipboard fallback, stale read, validation, preview and original import');
}
photoImport().catch(error=>{console.error(error);process.exitCode=1});
