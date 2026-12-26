  // 用户手动改动哪一项，就只更新那一项。载入卡片不改变默认纸卷与机型。
  const readPrefs=()=>JSON.parse(localStorage.getItem(storageKey)||"{}")||{};
  const remember=(key)=>{
    try{
      const saved=readPrefs();
      if(key==="profile")saved.profile=profile;
      else if(key==="stock")saved.stock=preferredStock;
      else if(key==="layouts")saved.styles={...saved.styles,[profile]:layout};
      else if(key==="length")saved.mm=+$("length").value;
      else saved[key]=$(key).checked;
      localStorage.setItem(storageKey,JSON.stringify(saved));
    }catch{}
  };
  try{
    const saved=readPrefs();
    if(!originalDesign){
      for(const key of ["supvan","b1pro"])if([0,1,2].includes(saved.styles?.[key]))profiles[key]=saved.styles[key];
      if(["50x30","50x70"].includes(saved.stock))$("stock").value=preferredStock=saved.stock;
      if(Number.isInteger(saved.mm)&&saved.mm>=30&&saved.mm<=100)$("length").value=saved.mm;
      $("frame").checked=saved.frame!==false;
      $("headings").checked=saved.headings!==false;
      layout=profiles.supvan;
      if(saved.profile==="b1pro")switchProfile("b1pro");else render();
    }
  }catch{}
  for(const id of ["lpSwitch","b1Switch"])$(id).addEventListener("click",()=>remember("profile"));
  for(const id of ["plus","minus"])$(id).addEventListener("click",()=>remember("length"));
  $("layouts").addEventListener("click",()=>remember("layouts"));
  for(const id of ["length","frame","headings","stock"])$(id).addEventListener("change",()=>remember(id));
