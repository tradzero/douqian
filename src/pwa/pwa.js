"use strict";
(()=>{
  const standalone=matchMedia("(display-mode: standalone)").matches||navigator.standalone;
  let promptEvent;
  const main=document.querySelector(".models");
  const group=document.createElement("div");
  group.className="installRow";
  group.innerHTML='<span id="offline" role="status">准备离线文件…</span><button class="quiet" type="button" id="install" aria-haspopup="dialog">安装豆签</button>';
  main.insertBefore(group,$("toolsOpen").parentElement);
  const panel=document.createElement("dialog");
  panel.setAttribute("aria-labelledby","installTitle");
  panel.innerHTML='<div class="between"><h2 id="installTitle">安装豆签</h2><button class="quiet" id="closeInstall" aria-label="关闭"><svg><use href="#i-x"/></svg></button></div>'+
    '<p>安卓 Chrome 中，打开右上角菜单，选择「安装并创建快捷方式」中的「安装」。Mac 上也可以点击 Chrome 地址栏里的安装图标。</p>'+
    '<p>如果没有出现安装选项，请用 Chrome 单独打开本应用的 HTTPS 或本机 localhost 地址。</p>'+
    '<p id="cacheInfo" class="tip"></p><p class="tip">点「保存豆卡」将豆单和 Logo 存在本机。清除网站数据会移除豆卡，备份或换设备请用「另存 HTML」。</p>'+
    '<div class="buttons"><button class="outline" id="installBack">返回</button><button class="primary" id="installNow" hidden>立即安装</button></div>';
  document.body.append(panel);
  $("install").hidden=!!standalone;
  $("install").onclick=()=>{if(!locked&&!pendingJob)panel.showModal()};
  $("closeInstall").onclick=$("installBack").onclick=()=>panel.close();
  window.addEventListener("beforeinstallprompt",e=>{
    e.preventDefault();promptEvent=e;$("installNow").hidden=false;
  });
  $("installNow").onclick=async()=>{
    const current=promptEvent;
    if(!current)return;
    promptEvent=null;$("installNow").hidden=true;
    try{await current.prompt();await current.userChoice;panel.close()}
    catch{$("cacheInfo").textContent="请尝试从 Chrome 菜单安装。"}
  };
  window.addEventListener("appinstalled",()=>{
    panel.close();promptEvent=null;$("install").hidden=true;
  });
  function status(title,details,ready=false){
    $("offline").textContent=title;
    $("offline").className=ready?"ready":"";
    $("cacheInfo").textContent=details;
  }
  async function register(){
    if(!window.isSecureContext||!("serviceWorker" in navigator)){
      status("未启用离线模式","离线安装需要支持服务工作线程的浏览器和 HTTPS 或本机 localhost。");
      return;
    }
    try{
      const reg=await navigator.serviceWorker.register("./sw.js",{scope:"./",updateViaCache:"none"});
      const ready=async()=>{
        const key="beanpress:"+reg.scope+":__BUILD__";
        if(!reg.active||!(await caches.has(key)))return;
        const cache=await caches.open(key);
        const paths=["index.html","pwa.js","manifest.webmanifest","icon-192.png","icon-512.png","maskable-512.png","apple-touch-icon.png"];
        const files=await Promise.all(paths.map(name=>cache.match(new URL(name,reg.scope).href)));
        if(files.every(f=>f?.ok)){
          status("离线就绪","应用文件已缓存在这台设备上。可关闭本地服务器或拔掉 USB 后，再从桌面图标打开。清除浏览器数据后需重新加载。",true);
        }else status("缓存不完整","请保持联网并重新打开页面。");
      };
      const watch=worker=>{
        if(!worker)return;
        worker.addEventListener("statechange",()=>{
          if(worker.state==="installed"&&navigator.serviceWorker.controller)status("有新版本","请先保存豆单，关闭所有豆签窗口后重新打开。");
          if(worker.state==="redundant"&&!reg.active)status("离线准备失败","请重新打开页面检查应用文件。");
        });
      };
      watch(reg.installing);reg.addEventListener("updatefound",()=>watch(reg.installing));
      await navigator.serviceWorker.ready;
      if(reg.waiting)status("有新版本","请先保存豆单，关闭所有豆签窗口后重新打开。");
      else await ready();
    }catch{status("未能离线缓存","请检查站点是否允许存储，或重新打开应用。")}
  }
  register();
  // 偏好与手动保存的豆卡分开。设备选择与日志不持久化。
  const storageKey="beanpress:prefs:"+new URL("./",location.href).pathname;
/* PREFERENCES */})();
