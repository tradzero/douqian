const vm=require('node:vm'),assert=require('node:assert/strict');
// 协议测试显式载入同一份样例，避免把编辑器的初始状态当成待打印数据。
module.exports=function sample(context,checkBlank=false){
  if(checkBlank){
    assert(vm.runInContext('[...fieldKeys,"brandName","calendar","newNote"].every(id=>!$(id).value)',context));
    assert(vm.runInContext('!raster && $("save").disabled && $("print").disabled && $("saveCard").disabled && $("savePage").disabled && $("warning").hidden',context));
  }
  vm.runInContext(`
    for(const [id,value] of Object.entries({brandName:"Pincle",bean:"卡马文迪",country:"肯尼亚",variety:"SL28/SL34",
      altitude:"1650",origin:"",process:"水洗",roast:"浅烘",roasted:"12/16",notes:"李子 · 黄糖 · 绿茶"}))$(id).value=value;
    markMode="brandMode";layout=0;refreshWidgets();render();
  `,context);
};
