"use strict";
// 只缓存本应用的静态文件。作用域中其他站点、蓝牙会话和用户设计不进入缓存。
const base=self.registration.scope;
const prefix="beanpress:"+base+":";
const version=prefix+"__BUILD__";
const resources=["index.html","manifest.webmanifest","pwa.js","icon-192.png","icon-512.png","maskable-512.png","apple-touch-icon.png"];
const files=new Set(resources.map(name=>new URL(name,base).href));
self.addEventListener("install",event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(version);
    await cache.addAll([...files].map(href=>new Request(href,{cache:"reload"})));
  })());
});
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==version).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch",event=>{
  if(event.request.method!=="GET")return;
  const url=new URL(event.request.url);
  url.search="";url.hash="";
  const key=url.href===base?new URL("index.html",base).href:url.href;
  if(!files.has(key))return;
  event.respondWith((async()=>{
    const cache=await caches.open(version);
    const hit=await cache.match(key);
    return hit||fetch(event.request);
  })());
});
